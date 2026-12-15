# Living Planet — Complete Handoff Guide (legacy v0.1 reading copy)

**Game baseline described below:** v0.1.0 · **Handoff edition:** 1 · **Date:** December 5, 2026

> **Note (2026-12-15):** This combined file is a **legacy v0.1 handoff reading copy** preserved for historical context. The current code is **v0.2.0 (world generation v2)** with format v2 saves, generator 2 (baked grid, hydrology, lakes/rivers, blended biomes, shader), generator 1 legacy compatibility, worker terrain/tree pipeline, and browser QA tooling. Those changes are documented in the individual guides under `docs/` (01–12), `VERSION-NOTES.md`, `README.md`, and `verification/VERIFICATION-REPORT.md`; where this reading copy conflicts with the source or individual guides, the current code and individual guides are authoritative.

This was the consolidated reading copy of the v0.1 handoff documentation. The complete ZIP also includes the original and offline HTML prototypes, exact source, pinned renderer dependency, fixtures, schema, and verification tools. Relative source links work when this document is opened at the root of the extracted package. The current user choices remain **Three.js and a 100 km radius**.

## Contents
1. [Living Planet — Complete Agent Handoff](START_HERE.md)
2. [Paste this into the next agent](NEXT_AGENT_PROMPT.md)
3. [Project instructions for the next agent](AGENTS.md)
4. [01 — Product vision and current scope](docs/01-PRODUCT-VISION-AND-SCOPE.md)
5. [02 — Setup, launch, packaging, and troubleshooting](docs/02-SETUP-AND-OPERATIONS.md)
6. [Architecture — exact v0.1 implementation](docs/03-ARCHITECTURE.md)
7. [World generation and editing — v0.1 reference](docs/04-WORLD-GENERATION.md)
8. [Rendering, terrain detail, cameras, and input — v0.1](docs/05-RENDERING-AND-CAMERAS.md)
9. [Saves and file formats](docs/06-SAVES-AND-FILE-FORMATS.md)
10. [Controls and user flows](docs/07-CONTROLS-AND-USER-FLOWS.md)
11. [08 — Source provenance, variants, and package contents](docs/08-PROVENANCE-AND-PACKAGE-CONTENTS.md)
12. [Known issues, limitations, and review priorities](docs/09-KNOWN-ISSUES.md)
13. [Testing and acceptance guide](docs/10-TESTING-AND-ACCEPTANCE.md)
14. [11 — Continuation roadmap and definition of done](docs/11-DEVELOPMENT-ROADMAP.md)
15. [12 — Engineering contracts for future extensions](docs/12-EXTENSION-CONTRACTS.md)
16. [Example worlds](examples/README.md)
17. [Verification report — handoff edition 1](verification/VERIFICATION-REPORT.md)
18. [Dependency and asset provenance](THIRD-PARTY-NOTICES.md)
19. [Version notes](VERSION-NOTES.md)


---

*Source document: START_HERE.md*

# Living Planet — Complete Agent Handoff

**Game baseline:** v0.1.0 · **Handoff edition:** 1 · **Prepared:** December 5, 2026  
**Owner:** Sal · **Approved direction:** Three.js, one 100 km-radius planet, eventual downloadable PC game.

Sal's assessment of the existing build: **“THIS IS A SOLID PROTOTYPE!”** His current request is to package the project and its documentation for another agent. The runtime source in `project/` is preserved byte for byte from the supplied source ZIP. This handoff adds documentation, examples, verification tools, and the exact pinned Three.js distribution.

## What to open first

1. Read [NEXT_AGENT_PROMPT.md](NEXT_AGENT_PROMPT.md) for the concise continuation brief.
2. Read [AGENTS.md](AGENTS.md) for project-specific working guidance.
3. Read [the current scope](docs/01-PRODUCT-VISION-AND-SCOPE.md) and [setup guide](docs/02-SETUP-AND-OPERATIONS.md).
4. Inspect [the architecture](docs/03-ARCHITECTURE.md), then the actual files in `project/src/`.
5. Read [known issues](docs/09-KNOWN-ISSUES.md) and [testing requirements](docs/10-TESTING-AND-ACCEPTANCE.md) before promising new features or performance.

The combined `Living-Planet-Handoff-Guide.md` is a convenient single-document reading copy. The individual documents and actual code remain the precise references.

## Fastest local start

From this folder, with Node.js and npm available:

```sh
cd project
npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
npm start
```

Open `http://localhost:5173` in a desktop browser with WebGL enabled. The offline install uses the supplied official npm package and does not need an internet download. It still requires Node.js/npm to be installed on the destination computer. The source advertises Node 18+; the handoff checks use the runtime recorded in `verification/`.

Run existing tests from `project/`:

```sh
npm test
```

From the handoff root, check the package and sample worlds:

```sh
node tools/verify-handoff.mjs
node tools/check-examples.mjs
```

## What is actually here

| Folder or file | Purpose |
|---|---|
| `project/` | Canonical editable source recovered from the original ZIP; vanilla JavaScript ES modules |
| `prototype/Living_Planet_v0.1.html` | Original combined HTML prototype; imports Three.js from a CDN |
| `prototype/Living_Planet_Offline.html` | Repackaged single-file build with the same game code and embedded pinned Three.js module; see verification status |
| `vendor/three-0.160.1.tgz` | Complete official pinned Three.js npm distribution for offline installation |
| `docs/` | Product requirements, engineering documentation, controls, limitations, acceptance tests, roadmap, provenance, and extension contracts |
| `schemas/` | Documented v1 save schema; runtime validation remains authoritative |
| `examples/` | Three newly created example world files, not previously saved personal worlds |
| `tools/` | Package verification, sample validation, and repeatable standalone-build utilities |
| `verification/` | Recorded checks, versions, outputs, and limits of verification |
| `references/` | Original user-provided planet image and historical planning document |
| `originals/` | Untouched source ZIP and separately supplied README/HTML variants |
| `MANIFEST.json` | File sizes and SHA-256 digests; excludes itself |

## Current functionality in one paragraph

The prototype defines a sphere with a fixed radius of **100,000 meters**. It supports an ocean canvas, seeded terrain generation, land/ocean/height/biome painting, sea-level and sunlight controls, God/orbit view, a height-following survey camera, procedural nearby conifer trees, undo/redo, one manual local save slot, and JSON import/export. It uses an adaptive cube-sphere mesh and camera-relative positioning. This is the starting point the user wants preserved and extended.

## Current boundaries

There is no bird avatar, walking-animal controller, rigid-body collision, background worker generator, autosave, world-slot library, bookmarks, water simulation, river system, cave system, dynamic ecosystem, or packaged desktop installer. There is no TypeScript, Vite, React, Rapier, or WebGPU implementation in this baseline. These appeared in earlier planning but are not dependencies of the delivered source.

The nine existing world-model tests pass in this handoff environment. Read `verification/VERIFICATION-REPORT.md` for the exact additional checks and browser/rendering limits. The user's positive assessment is valuable feedback, but does not establish hardware-independent performance or formal acceptance of every edge case.

## Recommended first continuation task

Establish a reproducible browser baseline on named hardware, preserve the user's world and visual direction, fix verified defects in place, then improve terrain continuity, editing responsiveness, and save reliability before adding the first bird controller. Keep the current 100 km radius unless Sal asks to change it.



---

*Source document: NEXT_AGENT_PROMPT.md*

# Paste this into the next agent

You are continuing **Living Planet**, a Three.js world-creation and exploration game for Sal. The attached `Living-Planet-Agent-Handoff` package contains the actual source, the accepted prototype, documentation, original inputs, sample saves, verification records, and the original pinned Three.js dependency.

Sal called this **a solid prototype** and wants to continue from it. Treat the existing experience as the baseline. Read `START_HERE.md`, `AGENTS.md`, `docs/01-PRODUCT-VISION-AND-SCOPE.md`, `docs/02-SETUP-AND-OPERATIONS.md`, `docs/09-KNOWN-ISSUES.md`, and `verification/VERIFICATION-REPORT.md` before changing code.

## Confirmed direction

- Keep **Three.js** and a **100 km radius** world (`RADIUS = 100000` meters).
- The eventual delivery target is a downloadable PC game. The current artifact runs in a browser; desktop packaging is pending.
- The player paints continents and oceans, sculpts terrain, and establishes procedural biomes and forests.
- The planet seen from orbit must be the same world explored close to the ground.
- The long-term forms are God, bird, and walking animal, with world saving and creative tools.
- The supplied reference image establishes a lush, atmospheric, stylized natural world. Preserve the clear, compact UI and the user's existing work.

## Actual baseline

`project/` is canonical. It is vanilla JavaScript ES modules, with Three.js **0.160.1**, a tiny Node HTTP server, and nine Node world-model tests. It is not yet TypeScript/Vite/React or an Unreal project. The old Unreal and larger-radius proposals in `references/Original-Planning-Document.md` are historical and superseded.

Implemented: ocean canvas; seeded globe terrain; land, ocean, raise, lower, forest, grass, desert, and snow brushes; sea and sun controls; orbit camera; height-following free survey; deterministic nearby conifers; undo/redo; one manual browser-local save; JSON import/export.

Pending: bird and animal bodies/controllers, physical collision, workers, autosave/recovery, world slots/bookmarks/player-position persistence, coherent rivers, caves, ecosystems, and desktop packaging. Read the known-issues register; code-level tests do not prove rendered terrain or performance.

## Start work

1. Verify package integrity with `node tools/verify-handoff.mjs` from the handoff root.
2. Enter `project/`; install using the bundled archive:

   ```sh
   npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
   npm test
   npm start
   ```

3. Open the local game, inspect actual rendering, and exercise generate, paint, rotate, zoom, survey, undo/redo, save/reload, and import/export. Record browser, hardware, settings, screenshots, console errors, and real frame times.
4. Preserve/export any user save before changes. Separate confirmed defects from static risks. Prioritize terrain/camera safety, responsive editing, stable tree identity, and reliable saving.
5. Follow `docs/11-DEVELOPMENT-ROADMAP.md` and the extension contracts. Make focused improvements to the existing source rather than replacing the project with a fresh scaffold. Do not silently upgrade Three.js or alter the generator without testing save compatibility.
6. Regenerate distributable HTML with the included build utility after source changes. Keep original artifacts as historical references; do not edit only the combined HTML and let the source drift.
7. Return the working build, exact changes, evidence of testing, and material remaining limitations. Distinguish features coded from features visually verified and measured.

The first full gameplay milestone remains: **paint an island, raise a forested ridge, choose it from orbit, fly down, land and walk, change something, save, restart, and revisit the identical place.** Extend the current prototype toward that outcome.



---

*Source document: AGENTS.md*

# Project instructions for the next agent

## Project identity

This is Living Planet for Sal. Current user choices are Three.js and a fixed **100 km radius** planet. The user approved the prototype's direction and requested a comprehensive handoff. Current and future direct user instructions override this file.

## Source of truth

- Edit `project/` for game changes.
- `project/src/world.mjs` owns serializable geography and generation; `project/src/game.mjs` adapts it to rendering, camera movement, interaction, and local persistence.
- `prototype/Living_Planet_v0.1.html` and `originals/` preserve the handed-over baseline. New standalone exports should be generated from source with `tools/build-standalone.mjs`.
- `references/Original-Planning-Document.md` is historical. Its Unreal recommendation and 250/1,000 km proposals are superseded by the confirmed stack and scale.
- Do not infer that the implemented code includes TypeScript, Vite, React, WebGPU, Rapier, workers, animal controllers, or autosave; it does not.

## Preserve the core contracts

- Meter-based canonical coordinates; base radius 100000 m; one world definition across all views.
- Stable seeded terrain and tree placement, independent of visit order and render LOD.
- Preserve existing saved worlds. Export a backup before migration; explicitly version changes that alter generated geography.
- Keep saveable world state separate from disposable Three.js objects.
- Preserve the user's authored changes and existing visual direction when fixing or extending behavior.
- Keep HUD space small and return input ownership correctly after menus and camera transitions.

## Work process

Read `START_HERE.md`, the current scope, architecture, known-issues register, and verification report. Reproduce issues before describing them as browser-observed defects. Make small changes with clear evidence rather than starting a replacement scaffold. Do not add dependencies or switch engines merely because an earlier plan mentioned them.

Run the existing world-model tests for world or persistence changes. Perform actual browser/gameplay verification for rendering, input, and camera changes. Add tests only when they cover a concrete behavioral risk. The HUD FPS readout is not a valid benchmark of slow frames; see the issues register.

Keep `project/` runnable with its documented commands. If introducing a build tool, workers, physics, or desktop packaging, record why, pin dependencies, maintain the local launch path, and update the architecture and setup documentation. Do not silently change generator algorithms or save semantics while refactoring.

## Handoff discipline

Record changed files, migration consequences, test commands and results, browser evidence, and known limitations. Update the status matrix and regenerated exports when functionality changes. Preserve baseline archives and make version identity clear. The copied `MANIFEST.json` describes this handoff snapshot; regenerate it deliberately for a new release.



---

*Source document: docs/01-PRODUCT-VISION-AND-SCOPE.md*

# 01 — Product vision and current scope

## The user goal

The user wants to paint a blank world with oceans and continents, use procedural generation to create natural landforms and biomes, explore the actual places seen from space, and save the world. Exploration should ultimately support a bird, a walking animal, and a powerful God view with creative tools. The world should feel massive and remain coherent across altitude and repeated visits.

The most useful product test is: **“I painted that mountain; now I can stand on it.”** This links authorship, geography, movement, and persistence. Features that support that experience have priority over breadth of effects or simulated systems.

## Decisions that carry forward

| Decision | Basis | Instruction for continuation |
|---|---|---|
| Three.js | User asked whether this could be built in Three.js and then authorized the build | Continue the actual Three.js source |
| 100 km radius | User: “Ok let’s begin 100km radius world” | Preserve 100000 meters, not 100 km diameter |
| Downloadable PC destination | User chose a downloadable PC game earlier | Browser is the current development surface; packaging remains future work |
| Planet continuity | Explicit requirement that forests and mountains visible from space are present on the ground | Keep one geographic source of truth |
| Saving | Explicit requirement | Protect current v1 saves and extend deliberately |
| Accepted prototype direction | User called it a solid prototype | Build on the delivered behavior and styling |
| Handoff now | User requested bundling and extensive documentation for another agent | Deliver exact source, evidence, and actionable continuation context |

No repo URL, distribution storefront, business model, multiplayer requirement, operating-system support matrix, target GPU, or delivery date was confirmed for this game. Avoid inventing those requirements. “Downloadable PC” does not establish that a Windows installer has already been produced or tested.

## Scale

The code's base spherical radius is 100000 m. Using `4πr²` and `2πr`, this implies approximately 125663.7 km² of total surface and 628.3 km of circumference. These are geometric dimensions, including ocean, not evidence of unique content or continuously simulated surface area.

`world.radius` in the save format is required to equal the fixed runtime constant. It is not currently a user-selectable world-size feature. Heights and sea level are offsets from that base sphere. A future size setting affects coordinate conventions, cell density, brush footprint, gravity assumptions, and save compatibility; it deserves explicit design work.

## Implemented versus intended

| System | Current implementation | Later goal |
|---|---|---|
| World shape | Cube-sphere patch geometry with canonical radial sampling | Smooth, robust orbit-to-surface terrain at sustained speeds |
| Creation | Ocean canvas; seed generation; eight brushes | Richer geographic tools, local regeneration, protected regions |
| Terrain edits | Ordered spherical dabs applied on pointer release | Responsive previews, spatial indexing, selective rebuilds |
| Biomes | Temperature/moisture heuristics plus four painted biome labels | Rich blending, more biomes, coherent climate and drainage |
| Vegetation | Stable cell-keyed procedural conifers near camera | More species, distant canopy detail, persistent individual changes |
| God mode | Orbit, zoom, paint, sea level, sunlight | Advanced inspection, bookmarks, staged environmental tools |
| Exploration | Height-following survey camera | Embodied bird flight, landing, then grounded quadruped movement |
| Collision | Camera elevation follows sampled terrain/water surface | Verified collision with terrain and nearby obstacles |
| Persistence | One manual localStorage slot, JSON import/export | Autosave, recovery, world slots, player state, bookmarks, migrations |
| Generation execution | Incremental mesh work on main thread | Budgeted worker jobs with revisions and cancellation |
| Distribution | Local browser source and combined HTML | Tested downloadable PC package |
| Ecosystems | No active ecology simulation | Optional local and regional systems after the core journey works |

The scope matrix is grounded in `project/src/world.mjs`, `project/src/game.mjs`, `project/index.html`, and `project/package.json`. A planned feature is not implemented merely because a previous assistant listed it in a roadmap.

## Visual intent

Use `references/Original-Planet-Visual.png` as mood: green organic landmasses, dark ocean, irregular coasts, atmospheric rim, and forests that feel part of the world. Keep the prototype's compact dark tool panel and mostly unobstructed globe. Ground-level exploration should remain readable and pleasant.

At the actual scale, forest coverage can represent the forest from orbit. Individual trees retain physical size and stable positions when approached. The reference's apparent orbital tree sizes are an artistic cue, not a requirement to enlarge trees with zoom.

## Player loop and priorities

The existing loop is paint/generate, inspect in God view, descend in survey, modify, save/export, and return. The next major player-facing expansion is a bird that makes traveling through the landscape enjoyable, followed by a grounded animal. Both must use the same world and must handle terrain readiness at transitions.

Prioritize the following, in order of dependency:

1. Reproducible launch and truthful evidence of rendering and performance.
2. Terrain continuity, camera/ground agreement, stable editing, and save reliability.
3. Enjoyable embodied flight and a safe landing transition.
4. Walking-animal collision and movement.
5. Additional terrain/biome variety and creative tools.
6. Optional rivers, caves, weather, and regional ecological experiments.

The initial experience does not require combat, hunger, crafting economies, civilizations, multiplayer, or a whole-planet food web. Those are unconfirmed expansions and can obscure the central creation/exploration work.

## What the user's approval means

The user likes the prototype and wants it preserved for continuation. That establishes a design baseline. It does not establish a measured frame-rate target, proof of every cube-face edge, lossless saving under all failure conditions, or compatibility with every browser/GPU.

The next agent should combine that positive feedback with the package's exact code and verification record. Make improvements concrete and reviewable, while keeping the creator-to-explorer experience recognizable.



---

*Source document: docs/02-SETUP-AND-OPERATIONS.md*

# 02 — Setup, launch, packaging, and troubleshooting

## What the project requires

The canonical project uses JavaScript ES modules, one pinned dependency (`three` version `0.160.1`), and a Node HTTP server. There is no compile/transpile stage. `project/package.json` advertises Node.js 18 or newer. See the recorded environment in `verification/` for what was actually used during assembly; compatibility with every advertised Node version has not been tested.

A renderer launch needs a desktop browser that supports the module syntax and WebGL used by this Three.js release, and working graphics support. Tests in `world.test.mjs` do not need Three.js or a GPU. Python is not needed to run the game or the Node handoff utilities.

## Recommended start: offline package installation

The complete official Three.js 0.160.1 npm archive is included in `vendor/`. From the extracted handoff root:

```sh
cd project
npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
npm start
```

Open `http://localhost:5173` on that computer. Keep the terminal running while using the game. Stop the server with Ctrl+C.

The install command deliberately uses the supplied archive, suppresses lifecycle scripts and network audit/funding calls, and leaves the preserved `package.json` and lock-file state unchanged. It creates `node_modules/` on the destination computer. The tarball has been checked against the integrity value reported by npm; metadata and license are in `vendor/`.

The server listens on `127.0.0.1`. This is a local development server, not a published website or an Electron executable. It can be opened by the user on the machine running it. A remote agent must use its own environment's supported preview/tunnel mechanism if one is available; do not claim its localhost is accessible on someone else's PC.

## Normal online installation

From `project/`:

```sh
npm install
npm start
```

This resolves the exact dependency version declared in `package.json`. A normal installation may create a new `package-lock.json`. Keep and review a lock file when establishing the next development release. The original archive did not contain a lock file, so none has been fabricated as part of the preserved baseline.

## Windows and macOS/Linux commands

The basic commands above work in a terminal with Node/npm on PATH. For a different port:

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

## Combined HTML options

### Original prototype

`prototype/Living_Planet_v0.1.html` is preserved exactly. It includes world/game logic and styles in one file, but imports Three.js first from jsDelivr and then from unpkg if needed. It is therefore not an offline artifact. A CDN failure, browser policy, or disabled WebGL can block startup.

### Offline repackaging

`prototype/Living_Planet_Offline.html` embeds the exact renderer module as data and imports it through a Blob URL. It contains the same world and game source, with packaging-specific loader/failure text. This avoids a CDN request for the renderer. Browser security policy and WebGL availability can still affect launch. The verification report distinguishes source/build checks from browser execution.

Neither HTML file is a native installer. Direct `file://` launch may have browser-specific storage behavior. For predictable local saves, prefer the HTTP-served canonical project and export backups. The offline HTML is useful as a portable preview and fallback artifact; edit source in `project/`.

## Rebuild standalone HTML after edits

From the handoff root:

```sh
node tools/build-standalone.mjs --mode=cdn
node tools/build-standalone.mjs --mode=offline
```

The offline mode expects the pinned module at `project/node_modules/three/build/three.module.js`, which the offline npm install provides. It also accepts `--three=/absolute/path/to/three.module.js`. The default outputs are `prototype/Living_Planet_Rebuilt.html` and `prototype/Living_Planet_Offline.html`; the original prototype cannot be overwritten by this utility. Use `--out=/absolute/path/to/new-file.html` for another destination.

This utility is intentionally limited to the current world/game module arrangement. It rejects unknown module shapes. If the project gains workers, additional imports, loaders, or assets, adopt a real bundler deliberately rather than extending string concatenation indefinitely. Bundle the required worker and asset URLs correctly and retain reproducible dependency versions.

## Available verification commands

From `project/`:

```sh
npm test
node --check src/world.mjs
node --check src/game.mjs
node --check server.mjs
```

From the handoff root:

```sh
node tools/check-examples.mjs
node tools/verify-handoff.mjs
```

The example checker invokes the actual importer and compares CPU reconstruction after JSON round-trip. It is not a browser or JSON Schema validator. The structural schema is supplemental; direction-vector length requires runtime validation. The integrity checker compares every listed baseline file against `MANIFEST.json`; it intentionally does not fail on new unlisted development files such as `node_modules/`.

## First manual session

Launch at a consistent local origin. If a valid local save exists, it is restored; otherwise the game begins with an ocean canvas. Paint Land or choose Generate. Rotate, zoom, paint a biome, and make a small Raise edit. Use Alt-click or Explore to enter survey mode. Scroll down and use WASD, Q/E, and drag-to-look. Return to God view, undo an edit, save, export, refresh, and import the export into a clean test origin or profile.

Observe actual render behavior and console errors. Do not substitute the CPU tests or HUD FPS number for visual and performance evidence. The controls reference and testing document provide the complete matrix.

## Troubleshooting

| Symptom | Check and next action |
|---|---|
| `node` or `npm` not found | Install a supported Node runtime on the destination machine and reopen its terminal. The dependency archive does not contain Node. |
| Missing `three.module.js` | Run the documented offline install from `project/`. Verify the file exists under `node_modules/three/build/`. |
| Dependency download error | Use the included tarball command rather than a CDN or registry download. |
| Source HTML opened directly fails imports | Start the local server and use HTTP; the canonical source is not a combined single-file build. |
| Port already in use | Stop the previous server or choose another port. Export/import saves when changing origins. |
| No apparent saved world | Confirm browser profile, hostname, protocol, and port. Local storage is origin-scoped and only one slot exists. |
| Browser reports unsupported/damaged save | Check schema version, exact radius, required fields, dab limits, finite numbers, and direction-vector lengths; use the runtime validator. |
| Biome painting does nothing | It applies only to exposed land above the shoreline threshold, and low-strength override thresholds are documented in known issues. |
| Land briefly disappears after an edit | Inspect the documented cache reset/reselection behavior; reproduce before fixing. |
| Survey moves through a tree | Obstacle collision and embodied movement are not implemented yet. |
| FPS number looks stable despite pauses | The current HUD clamps frame delta; record independent frame times. |
| Graphics context lost | Save/export if available, refresh, and capture the failure conditions. Automatic full recovery is not implemented. |

## Operational boundaries

There are no accounts, database, API keys, cloud backend, hosted game endpoint, or paid services required by the current project. Its persistent world is local JSON data. No project Git remote is configured in the supplied source. A future agent can initialize a repository or follow a user-provided repository workflow, but should not invent an existing deployment or release history.

Keep local development files and backups separate from public releases. If desktop packaging is introduced, explicitly define save directories, migration from browser exports, installer/build targets, update behavior, and platform tests. Those are future implementation tasks.



---

*Source document: docs/03-ARCHITECTURE.md*

# Architecture — exact v0.1 implementation

This document describes the source preserved in `project/`, not the broader game envisioned in the historical planning document. The supported design baseline is **Three.js 0.160.1, a 100,000 meter radius, a creator view, a survey camera, and a versioned procedural world**. The code is ordinary browser JavaScript ES modules. It is not TypeScript, Vite, Unreal, Electron, WebGPU, or a finished animal game.

All implementation statements below refer to the included source. Proposed changes are explicitly identified as future work.

## Source map

| File | Responsibility | Useful entry points |
|---|---|---|
| [project/package.json](project/package.json) | Project metadata, the pinned dependency, Node launch/test commands | `dependencies.three`, `scripts.start`, `scripts.test` |
| [project/index.html](project/index.html) | DOM interface, local Three.js import map, startup error surface | `#viewport`, `#panel`, `#loading`, dynamic import of `game.mjs` |
| [project/src/world.mjs](project/src/world.mjs) | Renderer-independent procedural definition, sphere coordinates, brush records, validation, tree placement | `newWorld`, `compileWorld`, `field`, `treeAt`, `validateWorld` |
| [project/src/game.mjs](project/src/game.mjs) | Scene, terrain meshes, detail selection, trees, cameras, input, local saves, UI wiring | `meshFor`, `selectTiles`, `updateCamera`, `replaceWorld`, `tick` |
| [project/src/style.css](project/src/style.css) | Compact creator interface, responsive layout, visibility and feedback styles | `.panel`, `.status`, `.move-pad`, `.hide` |
| [project/server.mjs](project/server.mjs) | Small static HTTP server for local development | HTTP request handler and `PORT` |
| [project/tests/world.test.mjs](project/tests/world.test.mjs) | Node tests of the pure world model | Nine `node:test` cases |
| [prototype/Living_Planet_v0.1.html](prototype/Living_Planet_v0.1.html) | Convenience single-file distribution with inline app code and remote Three.js imports | Dynamic CDN import and fallback |

The project sources are the maintainable implementation. The standalone HTML is a distribution snapshot; changes to it do not automatically update the project and vice versa.

## Runtime boundaries

### Authoritative world

The mutable `world` record holds the world name, version, fixed radius, seed, generated/blank flag, sea level, and ordered paint dabs. It has no Three.js objects, meshes, GPU buffers, DOM nodes, or class instances. `newWorld()` constructs this serializable record.

`compiled` is a derived copy created by `compileWorld(world)`. It precomputes each dab's spherical cutoff, `edge = cos(r / RADIUS)`. The renderer and tree sampler read this copy. Save/export writes `world`, which does not contain those cached cutoff values.

`field(compiled, direction)` is the authoritative terrain/biome query. The direction is intended to be a unit vector from the planet center. Its result includes underlying terrain height `h`, the height `surface` used by rendering and the survey camera, biome, temperature approximation, moisture approximation, and fine roughness. See [World generation](docs/04-WORLD-GENERATION.md) for exact equations.

**Source:** [world.mjs](project/src/world.mjs), `newWorld`, `compileWorld`, `field`; [game.mjs](project/src/game.mjs), `world`, `compiled`.

### Disposable rendering

Terrain `BufferGeometry`, vertex colors, computed normals, instanced tree transforms, selection queues, and the mesh cache are derived presentation data. Rebuilding these does not itself alter the saved world. The authoritative world can be evaluated without installing Three.js, which is why the Node tests can run independently of WebGL.

The initial separation is useful but incomplete: scene management, input, persistence, UI, and cameras all live in a single `game.mjs` module. Their responsibilities are functionally separated inside that file rather than enforced through separate modules.

### Transient application state

The following values are not persisted by v0.1:

- Orbit and survey camera position, orientation, altitude, current mode, or movement keys.
- Sun angle, brush radius, selected tool, brush strength, panel visibility, or renderer settings.
- Undo/redo stacks, uncommitted gestures, mesh/tree caches, animation frame counters, or performance display values.
- Bird/animal entities, object-removal exceptions, ecological time, and bookmarks; those systems do not exist yet.

**Source:** [game.mjs](project/src/game.mjs), module-level state, `save`, `exportWorld`, `setMode`.

## Coordinate contract

| Quantity | Representation | Meaning |
|---|---|---|
| Base radius | `RADIUS = 100000` | Meters from planet center to the base reference sphere |
| Sea level | `world.sea` | Meter offset from the base radius |
| Terrain height | `field(...).h` | Meter offset, clamped to −4,200 through +6,200 |
| Visible surface | `field(...).surface` | `max(h, sea)`; submerged terrain is rendered at the water surface |
| Geographic direction | `[x, y, z]` or normalized `Vector3` | Unit vector pointing from center to surface location |
| Canonical position | `direction * (RADIUS + height)` | Global planet-centered position in meters |
| Terrain tile center | `tile.center` | Base-sphere center of the tile, without terrain elevation |
| Terrain vertex coordinates | Global sampled position minus tile center | Local `Float32BufferAttribute` coordinates |
| Render origin | `origin = worldEye` | Global camera position, updated every frame |
| Rendered tile position | `tile.center - origin` | Camera-relative placement of a local terrain mesh |
| Three.js camera position | `(0,0,0)` | All scene content is positioned relative to the camera origin |

The code performs planet mathematics in JavaScript numbers and uploads local terrain coordinates as float arrays. It does not store a full dense planet mesh. Camera-relative placement is a precision strategy; it is not proof that every downstream effect or physics system is already precision-safe.

In the current display convention, positive Y is north; latitude is `asin(y)` and longitude is `atan2(x, z)`. Zero longitude points toward positive Z, with positive longitude toward positive X. The six cube faces have their own fixed addressing convention described in the world-generation document.

**Source:** [world.mjs](project/src/world.mjs), `RADIUS`, `faceDirection`; [game.mjs](project/src/game.mjs), `tileDesc`, `meshFor`, `updateCamera`, `tick`.

## Startup sequence

1. `index.html` establishes the interface and import map, then dynamically imports `src/game.mjs`.
2. `game.mjs` creates a default blank world and attempts to read `living-planet-world-v1` from `localStorage`.
3. A saved record is parsed and passed through `validateWorld`. Any startup storage/parse/validation error is swallowed; the default world remains.
4. The accepted world is compiled into precomputed dab records.
5. The renderer, camera, lighting, terrain group, vegetation group, atmosphere, stars, and brush cursor are created.
6. Event handlers are wired to the existing DOM.
7. `resize()`, `syncUI()`, and `updateCamera(0)` establish the initial state.
8. `resetTiles()` immediately builds six coarse root tiles. `selectTiles()` requests further detail where appropriate.
9. The loading screen is hidden and `requestAnimationFrame(tick)` begins.

The initial loading state ends before all desired refined terrain is available. Detail is progressively generated afterward. The dynamic import catch in HTML reports startup/import failures; it is not a general exception boundary for later animation callbacks.

**Source:** [index.html](project/index.html), module script; [game.mjs](project/src/game.mjs), top-level initialization and end-of-module startup calls.

## Update loop

The `tick(now)` frame performs these operations in order:

1. Schedules the next animation frame.
2. Computes frame delta and clamps it to 0.001–0.05 seconds.
3. Updates the smoothed displayed FPS estimate.
4. Advances the camera and repositions camera-relative objects.
5. Reconsiders terrain selection when at least 180 ms has elapsed and either the scene is dirty or survey mode is active.
6. Processes up to four queued terrain meshes, stopping after a completed mesh once elapsed work exceeds 10 ms.
7. Updates nearby tree patches, itself throttled to 160 ms.
8. Rebuilds the visible brush ring every third frame when necessary.
9. Renders the scene.
10. Updates the HUD when at least 300 ms has elapsed.

These are main-thread operations. There are no Web Workers, transferable mesh buffers, asynchronous generator jobs, or background terrain revisions in v0.1. A 10 ms check after an indivisible mesh build cannot guarantee a 10 ms worst-case generation budget. The displayed FPS also derives from the clamped simulation delta, so it is unsuitable as a production benchmark.

**Source:** [game.mjs](project/src/game.mjs), `tick`, `processTiles`, `updateTrees`.

## Editing transaction flow

An input gesture accumulates `makeStroke()` dab records in `gesture.dabs`. `world` and `compiled` remain unchanged while dragging. The ring previews the brush footprint; it does not preview the resulting heightfield.

On pointer release, `endGesture()` appends all dabs from that gesture and calls `replaceWorld()` once. The previous full world is cloned into undo history, redo is cleared, and the new world is compiled. All terrain meshes and tree caches are discarded and six root tiles are rebuilt. The interface marks the world unsaved.

One gesture is therefore one undo action but may contain many saved dabs. `world.strokes.length` counts dabs, not complete mouse gestures. Up to 35 prior full-world snapshots are retained in the ordinary edit path, and up to 1,600 dabs are accepted in a world.

`Generate`, `Blank ocean`, importing a file, and committing a sea-level slider change also replace the world through this path. Changing the name mutates `world.name` directly, marks it unsaved, and does not create an undo snapshot. Sun and brush settings are transient UI changes.

**Source:** [game.mjs](project/src/game.mjs), `addDab`, `endGesture`, `replaceWorld`, `undoWorld`, `redoWorld`, UI event handlers.

## Persistence boundary

`save()` writes exactly the current serializable world to one local-storage key. `exportWorld()` writes the same record as a readable JSON download, named from the sanitized world name plus `.planet.json`. Import performs a file-size check, JSON parsing, and `validateWorld()` before replacing the current world.

There is no automatic periodic save, named multi-slot database, transactional file-write layer, backup rotation, or separate generator-version field. The top-level version is `1`; changing noise or placement formulas while retaining that version may change old worlds. See [Saves and file formats](docs/06-SAVES-AND-FILE-FORMATS.md) for the exact compatibility contract and outstanding persistence work.

**Source:** [world.mjs](project/src/world.mjs), `validateWorld`; [game.mjs](project/src/game.mjs), `storageKey`, `save`, `exportWorld`, import handler.

## Debug surface

The runtime exposes `window.planetDebug` with three methods:

```js
planetDebug.getWorld()
// Structured clone of the serializable world; modifying it does not edit the game.

planetDebug.sample([0, 0, 1])
// Normalizes the input direction and returns the authoritative field sample.

planetDebug.stats()
// { mode, tiles, cache, trees, radius, eye }
```

`eye` is a canonical planet-centered meter position. `tiles` counts selected visible patches, not the complete cache. `trees` is a recently sampled nearby count and should not be treated as a permanent population count. The debug API does not include an edit/load method or a camera setter.

**Source:** [game.mjs](project/src/game.mjs), `window.planetDebug`.

## Extension seams for the next agent

The following are proposals, not existing implementations:

1. Extract scene lifecycle, terrain streaming, cameras, input, persistence, and UI from `game.mjs` without changing the existing world field contract.
2. Add an explicit generator revision before modifying formulas that determine saved-world appearance.
3. Move mesh sampling into workers with revision-tagged results and stale-result rejection.
4. Replace whole-world cache invalidation with spatially indexed dirty regions and ancestor-summary updates.
5. Introduce physics and creature controllers as consumers of canonical terrain samples and validated local collision meshes.
6. Retain the distinction between stable world cells and camera-dependent render patches when adding persistent tree edits or wildlife.
7. Extend saves through explicit versioning for camera position, bookmarks, object exceptions, and simulation state.

Before any major refactor, preserve the shipped v0.1 files and confirm the existing deterministic tests. Code existence and pure-model tests do not establish visual LOD quality, continuous collision, or acceptable hardware performance.



---

*Source document: docs/04-WORLD-GENERATION.md*

# World generation and editing — v0.1 reference

This is a source-grounded description of [project/src/world.mjs](project/src/world.mjs). All distances in the generator are meters unless identified as cube coordinates, angular quantities, or dimensionless noise. These formulas define how version-1 worlds reconstruct; changing them requires a compatibility decision.

## 1. Fixed planet and pure sampling

`RADIUS = 100000` defines a 100 km reference radius. The world record also carries `radius`, but generation uses the constant and the importer requires the same fixed value. Merely editing JSON `radius` cannot resize a valid world.

Call `field(world, d)` with a unit direction `d = [x,y,z]` from the center. At a returned height `h`, the underlying terrain point is:

```text
P = d × (100000 + h)
```

The rendered position instead uses `surface = max(h, sea)`. An underwater seabed still exists as a sampled height, but the current mesh covers it with a flattened colored surface at sea level. There is no separate transparent ocean mesh or fluid solver.

`field()` is deterministic for the same inputs and implementation. It contains no clock, random call, camera state, visit order, or rendering object. The public function does not normalize its input internally; normal callers provide unit directions.

## 2. Noise primitives

### `hash(x, y, z, seed)`

Integer cell coordinates are mixed using JavaScript signed 32-bit bitwise operations and `Math.imul`. The constants are:

| Input/component | Multiplier |
|---|---:|
| X | 374761393 |
| Y | 668265263 |
| Z | 1274126177 |
| Seed | 1597334677 |
| Final mixing multiplication | 1274126177 |

After XOR/shift mixing, the final unsigned integer is divided by 4,294,967,296. The result is in `[0, 1)`. These exact constants and conversion rules are part of the current procedural identity contract.

### `noise(x, y, z, seed)`

This is trilinearly interpolated 3D value noise:

1. Take the enclosing integer lattice cell using `floor` on each coordinate.
2. Compute local fractions within that cell.
3. Apply cubic smoothing `t²(3 − 2t)` to each fraction.
4. Hash all eight lattice corners.
5. Interpolate across X, then Y, then Z.
6. Map the result from approximately `[0,1)` to `[-1,1)`.

It is not Perlin gradient noise, simplex noise, a tectonics simulation, or an erosion solver.

### `fbm(d, f, seed, n=4)`

The helper sums `n` noise octaves. Initial amplitude is `0.54`. After each octave, frequency multiplies by `2.07`, amplitude halves, and the seed offset advances by `1013`.

```text
value = Σ [0.54 × 0.5^i × noise(d × f × 2.07^i, seed + 1013i)]
```

The sum is not normalized by accumulated amplitude. Frequency is applied to the unit-direction vector, not directly to a meter position. Physical feature size therefore depends on the planet radius and the projection around the sphere.

## 3. Base heightfield

For a given seed and direction, the following values are computed:

```text
continent = fbm(d, 2.65, seed, 5)
rolling   = fbm(d, 15, seed + 48, 4)
ridge     = (1 - abs(fbm(d, 9, seed + 216, 4)))^3
            × max(0, fbm(d, 4.6, seed + 11, 3) + 0.22)
rough     = fbm(d, 410, seed + 608, 3) × 19
            + fbm(d, 3200, seed + 718, 2) × 2.8
```

If `generated` is true:

```text
h = (continent + 0.035) × 3800 + rolling × 350 + ridge × 1900
```

For a blank ocean canvas:

```text
h = -680 + rolling × 100
```

Paint dabs are applied to that base height in saved order. Fine `rough` is added only after all dabs. The final underlying height is clamped to `[-4200, 6200]` meters.

This means paint operations do not completely flatten fine procedural roughness, and ocean/land target formulas have the rough term applied afterward. There is no separate mountain-ridge drawing tool in this implementation; the `raise` brush creates elevation, while the generated base and Land target contain ridge-like detail.

## 4. Spherical brush representation

Each saved dab has the shape:

```json
{
  "tool": "land",
  "d": [0, 0, 1],
  "r": 20000,
  "s": 0.85
}
```

`d` is the center direction, `r` is the great-circle footprint radius measured on the base sphere, and `s` is strength. `makeStroke()` normalizes direction, clamps radius to 300–55,000 m, and clamps strength to 0.05–1. The UI presents radius in kilometers and strength as a percentage.

`compileWorld()` computes a cutoff cosine for each dab:

```text
edge = cos(r / RADIUS)
```

At sample direction `d`, let `v = dot(d, dab.d)`. The dab is ignored when `v <= edge`. Inside the footprint:

```text
a = smooth((v - edge) / (1 - edge)) × dab.s
```

This is a smoothed falloff in cosine-space, not a linear falloff with geodesic distance. Assuming normalized directions, the center receives full strength and the outer edge approaches zero.

### Height operations

| Saved tool | Operation before final roughness/clamp |
|---|---|
| `land` | `h = mix(h, max(h, 360 + rolling×420 + ridge×1250), a)` |
| `ocean` | `h = mix(h, min(h, -420 + rolling×85), a)` |
| `raise` | `h += a×850` |
| `lower` | `h -= a×850` |

Land never lowers the current pre-rough height. Ocean never raises it. Raise and lower are additive per dab, so overlapping dabs in one mouse gesture accumulate. Reversing operation order can produce a different world.

Land and ocean targets are offsets from the fixed reference radius, not from the current sea level. Consequently, at a high sea level a weak Land stroke may remain underwater; at a sufficiently low sea level an Ocean target may be exposed. The importer permits sea levels beyond the UI slider's ±500 m range.

### Biome operations and precedence

`forest`, `grass`, `desert`, and `snow` record an override when the local influence `a > 0.20`. Later eligible biome dabs replace earlier ones, storing both the latest tool and its influence.

After height and automatic biome computation, that stored override is applied only if:

```text
h > sea + 28 AND last_override_weight > 0.22
```

This has two consequences for the next agent to understand:

- Explicit biome paint cannot replace submerged ocean or the coastal strip.
- A later biome dab with influence between `0.20` and `0.22` can replace an earlier override record but fail the final application threshold, revealing the automatic biome. This is current code behavior, not an intended design guarantee.

An ordinary UI strength below or equal to 20% cannot establish a biome override even at the brush center. A strength above 20% but at or below 22% can establish an intermediate override record but cannot pass the final threshold.

## 5. Temperature, moisture, and biome classification

After all height operations:

```text
temperature = 1 - abs(d.y)×0.88 - max(h,0)/4600
              + fbm(d, 5, seed+34, 3)×0.16

moisture    = fbm(d, 6.4, seed+990, 4) + 0.12
```

These are dimensionless artistic controls. They do not report degrees Celsius, relative humidity, rainfall, wind, or physical climate simulation.

The automatic biome uses this ordered decision table:

| Priority | Condition | Result |
|---:|---|---|
| 1 | `h < sea` | `ocean` |
| 2 | `h - sea < 28` | `shore` |
| 3 | `temperature < 0.18` | `snow` |
| 4 | `moisture < -0.12` and `temperature > 0.46` | `desert` |
| 5 | `moisture > 0.025` | `forest` |
| 6 | Otherwise | `grass` |

The explicit-paint logic described above is applied afterward. Biome selection itself is categorical; v0.1 has no continuous biome-weight map or blended ecological rules. Vertex-color interpolation can soften its rendered appearance without changing that discrete classification.

The returned sample is:

```text
{ h, surface: max(h, sea), biome, temperature, moisture, rough }
```

## 6. Terrain coloring

`terrainColor()` returns linear RGB values for a vertex-colored material. The initial palette is specified in sRGB bytes and converted through the standard piecewise transfer curve inside the source.

| Palette key | Source sRGB bytes |
|---|---|
| Deep water | `(10,36,57)` |
| Mid-depth water | `(17,73,101)` |
| Shallow water | `(38,127,132)` |
| Sand | `(182,158,106)` |
| Forest | `(38,82,43)` |
| Grass | `(105,144,72)` |
| Desert | `(191,142,77)` |
| Snow | `(210,226,231)` |
| Rock | `(113,109,101)` |

For submerged samples, depth is `sea - h`; a normalized depth `q = clamp(depth/800, 0, 1)` transitions shallow→mid over `q=0..0.35`, then mid→deep over `q=0.35..1`.

For exposed samples, the biome selects the base color. Except for a snow biome, a rock blend increases from 1,100 m with `clamp((h−1100)/1800, 0, 0.86)`. All exposed colors gain a snow blend above 2,300 m using `smooth((h−2300)/1500)`.

Finally, each component is multiplied by:

```text
1 + fbm(d, 80, seed+309, 3)×0.35 + rough×0.003
```

and clamped to `[0,1]`.

Color snow/rock thresholds use absolute height above the base radius. They are separate from biome classification and can affect the appearance of an explicitly painted biome. Forest color is a biome-based proxy; it is not a filtered aggregate of the actual near-field tree population.

## 7. Cube-sphere addressing

`faceDirection(face,u,v)` normalizes one of six cube-face vectors:

| Face index | Cube face | Unnormalized vector |
|---:|---|---|
| 0 | +X | `(1, v, −u)` |
| 1 | −X | `(−1, v, u)` |
| 2 | +Y | `(u, 1, −v)` |
| 3 | −Y | `(u, −1, v)` |
| 4 | +Z | `(u, v, 1)` |
| 5 | −Z | `(−u, v, −1)` |

Face coordinates usually range from −1 to +1. This is a normalized cube projection, not an equal-area sphere projection; spatial area and spacing vary across a face.

`faceUV(face,d)` inverts a specified face projection when the direction points into that face's hemisphere. It can return coordinates outside `[-1,1]`; callers decide whether those coordinates are close enough to the face. It returns `null` for the opposite hemisphere, and does not choose a canonical dominant face automatically.

For a quadtree tile at level `L`, integer indices `(x,y)` have:

```text
size = 2 / 2^L
u = x×size − 1
v = y×size − 1
```

The tile covers `[u,u+size] × [v,v+size]`. Identical surface directions sampled on neighboring face edges evaluate the same procedural field. The model tests check selected matching directions; they do not validate every rendered transition or collision seam.

## 8. Deterministic tree population

`treeAt(world, face, x, y, grid=16384)` describes one candidate in a permanent 16,384×16,384 cell lattice per face. The candidate does not depend on render quadtree level or camera position.

Position jitter is deterministic:

```text
a = hash(x,y,face, seed+101)
b = hash(x,y,face, seed+102)
u = -1 + 2×(x + 0.1 + 0.8a)/grid
v = -1 + 2×(y + 0.1 + 0.8b)/grid
d = faceDirection(face,u,v)
```

Candidates stay inside their cell with a margin, avoiding exact duplicated face-edge positions. A candidate is omitted unless its sample is forest, its terrain is at least 35 m above sea level, and `hash(...,seed+103) <= 0.76`.

An accepted candidate returns:

```text
id    = "face:x:y"
d     = the candidate direction
h     = sampled underlying terrain height
size  = 3.5 + hash(...,seed+104)×7
shade = hash(...,seed+105)
```

`size` is in `[3.5,10.5)` and is a model-scale parameter, not the exact final tree height. The current rendered crown top is approximately `1.1×size` above terrain. The renderer uses a cylinder trunk and a conical crown; there is no species asset library, tree growth, or branch geometry.

The permanent lattice contains many potential cells, but the game only evaluates nearby patches. At the nominal cube plane scale the cell increment is approximately `200000/16384 = 12.207 m`, with projected surface spacing varying over the sphere. Occupancy is additionally constrained by biome and terrain height.

Stable ID does not mean a tree is serialized individually. An unedited tree is reconstructed from the world. Persistent single-tree removal, health, planting, or species changes are not stored in v0.1.

## 9. UI stroke sampling

The input layer in [game.mjs](project/src/game.mjs), `addDab`, rejects a new pointer sample when its dot product with the previous dab exceeds `cos(0.21×brushRadius/RADIUS)`. For normalized directions, that enforces roughly 21% of the brush radius between accepted dabs.

It does not insert interpolated dabs along a fast pointer path. A fast gesture can therefore leave wider gaps depending on event sampling. The total cap is 1,600 saved dabs, and committing a gesture records one undo snapshot.

## 10. Compatibility and extension guidance

Keep these invariants when continuing the game:

- A direction and saved world determine the geography independently of the viewer.
- Global terrain and painted overrides are sampled through one authoritative definition.
- Permanent vegetation identity is independent of terrain LOD and chunk visitation order.
- Coordinate units and the fixed-radius constraint are explicit.
- Changes to noise, paint precedence, classification thresholds, projection, hash constants, or tree-grid mapping are world-generation changes.

Possible future upgrades include spatially indexed dabs, baked edit tiles, continuous biome weights, watershed-aware rivers, and a separate generator version. They are not present in the preserved runtime. Add migrations or retained generators before changing saved-world appearance.



---

*Source document: docs/05-RENDERING-AND-CAMERAS.md*

# Rendering, terrain detail, cameras, and input — v0.1

This document maps the actual behavior of [project/src/game.mjs](project/src/game.mjs). It is a continuation guide, not a claim that the prototype has completed visual, collision, or performance verification. The pure terrain function is documented separately in [World generation](docs/04-WORLD-GENERATION.md).

## 1. Renderer and scene composition

| Component | Current configuration |
|---|---|
| Renderer | `THREE.WebGLRenderer`, antialiasing requested, high-performance power preference |
| Pixel ratio | `min(devicePixelRatio or 1, 1.6)` |
| Output | sRGB output, ACES filmic tone mapping, exposure 1.2 |
| Camera | Perspective, 49° vertical FOV, far plane 3,500,000 m |
| Ground material | Vertex-colored `MeshStandardMaterial`, roughness 0.96, metalness 0 |
| Ambient light | Hemisphere light, sky `0xbad6f5`, ground `0x354f46`, intensity 1.4 |
| Sun | Directional light `0xffeac3`, intensity 2.6 |
| Atmosphere | Additive transparent sphere with a view-angle limb shader |
| Stars | 2,300 seeded points on a distant sphere, 1.3-pixel point size |
| Brush ring | 96-segment line loop, transparent, depth test disabled |

There is no WebGPU renderer, post-processing chain, cloud system, texture atlas, shadow-map configuration, separate water material, or glTF asset pipeline in this version. Stylized trees use built-in geometries.

The sun slider places the directional light at `(sin(a)×10000, 6800, cos(a)×10000)` around the unchanged target. It rotates azimuth while retaining a fixed Y component. It does not store a planetary clock or simulate seasons.

**Source:** [game.mjs](project/src/game.mjs), scene initialization, `setSun`.

## 2. Terrain tile representation

The six roots each represent one cube face. A tile descriptor contains:

```text
{ f, l, x, y, u, v, size, d, id, center, width }
```

- `f`: face index.
- `l`: refinement level.
- `x,y`: integer tile index at that level.
- `u,v,size`: cube-face footprint from `tileBounds()`.
- `d`: normalized direction through the tile center.
- `id`: `face/level/x/y` cache key.
- `center`: `d×RADIUS`, a reference point for local geometry.
- `width`: `size×RADIUS`, a nominal plane-space width used as an LOD heuristic.

The width is not an exact geodesic edge length. Refinement levels and tile identities are presentation choices; they are not the permanent tree-cell coordinates or saved paint records.

### Mesh construction

`N = 20` means 20×20 surface quads, using 21×21 = 441 height/color samples per tile. Each sample derives its direction from the tile's cube coordinates and queries the shared `field()`.

The vertex position is:

```text
direction×(RADIUS + sample.surface) − tile.center
```

There are 800 top-surface triangles. A perimeter of 80 vertices is duplicated downward to form skirts, adding 160 triangles and 80 vertices. A complete tile therefore has 521 vertices and 960 triangles before any renderer-side processing. The indexed geometry computes normals and a bounding sphere after construction.

Skirt depth is `clamp(tile.width×0.055, 1, 350)` meters. Their vertex colors are darkened to 80% of the associated top-edge color.

The skirts are a visual gap-covering measure. There is no cross-tile neighbor-level balancing, explicit crack-free stitching, geomorphing, synchronized edge normals, or physics collider generation. These remain important future validation and implementation work.

**Source:** [game.mjs](project/src/game.mjs), `tileDesc`, `meshFor`.

## 3. Quadtree selection and cache

Current constants are:

| Constant | Value | Meaning |
|---|---:|---|
| `N` | 20 | Quads per tile edge |
| `MAX_LEVEL` | 15 | Maximum refinement depth |
| `MAX_CACHE` | 420 | Desired cached mesh count before pruning |
| `MAX_VISIBLE` | 300 | Refinement guard based on already selected leaves |
| Selection interval | 180 ms | Minimum interval between selection passes |
| Split threshold | 0.39 | Nominal tile width divided by adjusted camera distance |
| Generation count | 4 | Maximum queued tile builds attempted per frame |
| Generation elapsed check | 10 ms | Stop after a completed build if this threshold is exceeded |

At level 15, the nominal tile width is `200000/32768 ≈ 6.104 m`, giving nominal sample spacing of approximately 0.305 m. The actual selected detail depends on camera location, visibility heuristics, cache availability, and the refinement budget. This is a theoretical finest patch scale, not a promise of that detail over the whole sphere.

### Split decision

`selectTiles()` traverses roots in face order and children in Y-major, X-minor order. For each candidate:

1. Find its base-center distance to the camera.
2. Compute `front = dot(tileDirection, cameraDirection)`.
3. Compute a horizon heuristic `RADIUS / max(RADIUS+1, cameraRadius)` and angular allowance `tile.size×0.9`.
4. In survey mode and very close in angular direction (`front > 0.999`), also sample terrain height at the tile center to improve the distance estimate above mountains.
5. Use the smaller base-center or adjusted-center distance for the LOD score.
6. Split only when below max level, within the rough leaf budget, near the visible hemisphere, and score exceeds 0.39.

When a split is desired, all four children are requested. The parent remains visible until all four exist in the cache. When ready, traversal descends into those children.

The horizon test controls refinement; it does not remove every back-side coarse tile from the selected list. Three.js mesh culling and depth rendering still participate. Parent-to-children transition is a discrete replacement rather than a morph.

### Queue behavior

`ensure(tile, false)` places missing descriptors in `queued`. `ensure(tile, true)` builds immediately. `processTiles()` sorts queued candidates by distance to their base centers, builds at most four, and sets `dirty` so another selection can use the completed children.

The queue is cleared and rebuilt at each selection pass. This discards obsolete requests but is not asynchronous job cancellation: all mesh work occurs on the main thread. The elapsed-time check happens after each full tile, so a single expensive mesh may exceed the intended budget.

### Cache behavior

After selection, the code tries to prune cached nonvisible, nonroot, nonqueued tiles, oldest-use first. Cached parents can be reused when zooming away.

Treat both cache and visible counts as **soft limits**. Visible/queued/root meshes are exempt from eviction, so `MAX_CACHE` need not be a strict upper bound. The visible-count guard is checked during depth-first recursion and already queued siblings/roots can still be added, so `MAX_VISIBLE` is not a strict final leaf cap either.

An edit currently invokes `resetTiles()`, disposes all tile geometries, clears queues and tree groups, immediately reconstructs the six roots, and resumes refinement. No regional dirty map exists.

**Source:** [game.mjs](project/src/game.mjs), `ensure`, `resetTiles`, `selectTiles`, `processTiles`.

## 4. Camera-relative rendering

`worldEye` stores the camera's canonical global meter position. Each frame, `origin` copies `worldEye` and the actual Three.js camera is placed at zero. The camera looks along the calculated forward direction with a radial/tangent-derived up vector.

Each visible terrain mesh moves to `tile.center - origin`. Its local vertex buffer remains unchanged. Tree patch groups use the same translation, and the atmosphere's center is moved to `-origin`.

This keeps local geometry relatively small while traversing a much larger world. It does not yet include a local physics frame, origin-shift event bus, or a complete audit of all future shaders and effects.

Stars remain centered in render space and do not follow `-origin`; they act as a distant sky background. The directional light and target also remain in the render scene, preserving their direction rather than representing a physical orbiting sun position.

The near plane becomes 0.12 m only when survey height is below 120 m; otherwise it is 0.7 m. The far plane remains 3,500,000 m. Precision and clipping need validation at every altitude.

**Source:** [game.mjs](project/src/game.mjs), `updateCamera`, terrain/tree scene positioning.

## 5. Near-field vegetation renderer

Permanent tree placement is defined by `treeAt()` in `world.mjs`. Rendering groups that placement into level-10 cube-face patches:

- `TREE_LEVEL = 10`, so each face has 1,024×1,024 potential tree patches.
- Each patch evaluates `TREE_CELLS = 16` candidates per axis: 256 candidates.
- Thus the permanent per-face cell grid is `1024×16 = 16384`, matching `TREE_GRID`.

Each populated patch uses two `InstancedMesh` objects: one for trunks and one for crowns. Empty patches still have a group and count but no instanced geometry.

### Geometry and dimensions

The shared trunk is a five-sided unit-height cylinder with top radius 0.18 and bottom radius 0.28. The shared crown is a seven-sided unit-radius/unit-height cone. Instances align their local Y axis with the outward radial direction.

For scale parameter `s`:

| Part | Center above sampled terrain | Instance scale |
|---|---:|---|
| Trunk | `0.24s` | `(0.22s, 0.48s, 0.22s)` |
| Crown | `0.70s` | `(0.35s, 0.80s, 0.35s)` |

The crown top reaches approximately `1.10s`; the trunk bottom sits at the underlying field height. Crown color is a deterministic HSL variation from the saved world's seed and cell key.

There is no tree collider, animation, wind deformation, species selection, impostor system, or canopy-mesh LOD. Distant forests are simply the terrain's forest biome color.

### Selection and visibility

`updateTrees()` runs at most once per 160 ms. If the camera's height above the sampled surface exceeds 1,300 m, it hides the vegetation group and returns. Existing patches can remain cached while hidden.

Below that threshold, selection uses a nominal radius:

```text
limit = 850 + clamp(height, 0, 900) × 0.55
```

Potential nearby patches are collected on face projections within ±1.04 of the face bounds, accepted by center distance `< limit + 140`, sorted nearest-first, and truncated to 75 patches. At most four new tree patches are constructed per update. Patches no longer selected are removed.

This creates an abrupt altitude cutoff and a limited nearest-patch region. Cross-face continuity, appearance/disappearance, and total instance cost need visual testing. The 75-patch maximum corresponds to at most 19,200 candidate cells before biome/occupancy rejection, not a guaranteed visible tree count.

**Source:** [game.mjs](project/src/game.mjs), `treePatch`, `clearTrees`, `updateTrees`; [world.mjs](project/src/world.mjs), `treeAt`.

## 6. Atmosphere and background

The atmosphere is a sphere at radius 102,350 m. Its fragment opacity is proportional to `(1 − max(0, dot(normal, eyeDirection)))^3.4`, producing a view-angle rim. It is additive, transparent, front-sided, and does not write depth.

The sphere is visible only when altitude above the base radius exceeds `RADIUS×0.035 = 3500 m`. Close to the ground, a flat background-color interpolation provides the sky instead:

```text
sky = clamp(1 − surveyHeight/17000, 0, 1)
background = lerp(darkSpace, blueGraySky, sky×0.65)
starOpacity = 0.65×(1 − sky)
```

The close-range sky factor is applied only in survey mode. This is a stylized presentation approximation; it is not physically based atmospheric scattering, cloud occlusion, aerial perspective, or a seamless volumetric atmosphere model.

**Source:** [game.mjs](project/src/game.mjs), atmosphere shaders and `updateCamera`.

## 7. God/orbit camera

Initial longitude is 0.47 radians, latitude 0.25 radians, and altitude 168,000 m above the base sphere. The direction is:

```text
(sin(longitude)×cos(latitude),
 sin(latitude),
 cos(longitude)×cos(latitude))
```

The camera position is that direction times `RADIUS + orbitAlt`, and it looks directly toward the planet center. Its tangent-up vector comes from `basis(direction)`.

Altitude is clamped to:

```text
minimum = max(110, sampledSurfaceHeight + 45)
maximum = 510000
```

This provides a sampled clearance, not a tested mesh/physics collision response. Orbit mode remains a center-looking view even close to the ground.

Right-, middle-, Shift-left-, or Rotate-tool dragging changes longitude by `−dx×0.005` and latitude by `+dy×0.005`. Latitude is limited just inside ±π/2. The Rotate / pan label does not mean an independent screen-space panning system exists.

## 8. Survey camera

Entering survey mode starts at 3,200 m above the sampled surface of the selected direction. Yaw resets to 0.25 radians and pitch to −0.24 radians. The creator panel hides and movement hints/crosshair appear.

The camera is **height-following free exploration**, not a ballistic flying creature. Every frame it evaluates terrain/water height under the current radial direction and positions itself at that surface plus `surveyHeight`.

Movement constructs local east/north tangent vectors from the radial normal. WASD/arrow input is combined, normalized to avoid faster diagonal movement, and advances the normal by:

```text
normal = normalize(normal + movementDirection × speed × dt / RADIUS)
speed  = (22 + 0.075×surveyHeight) × boost
boost  = 5 when Shift is held; otherwise 1
```

Speed is in approximately surface meters per second under this step approximation. It rises with altitude: at 3,200 m the nominal base speed is 262 m/s. The earlier illustrative 60 km/h bird speed is not the implemented survey speed.

Q/E change height by `max(12, 0.8×surveyHeight)×dt`. Height is clamped to 3–60,000 m. Looking changes yaw by `−dx×0.004`, pitch by `−dy×0.004`, with pitch constrained to −1.45 through +1.45 radians. Forward direction combines heading and radial normal using cosine/sine of pitch.

Changing pitch does not change WASD's tangent travel direction. The camera automatically rises/falls with sampled terrain to preserve requested clearance. It can pass through trees or other future obstacles because no collision system exists.

Returning to God view copies the current direction into orbit latitude/longitude, then uses an altitude of at least 8,000 m and otherwise current survey clearance plus sampled surface height plus 5,000 m. It is a direct mode change; there is no animated ground-to-orbit transition.

At the exact poles, `basis()` falls back to a fixed X direction when the cross product with global Y becomes nearly zero. This prevents a zero-length vector but does not guarantee smooth heading transport across poles. Validate polar travel before treating orientation as solved.

**Source:** [game.mjs](project/src/game.mjs), `basis`, `orbitDirection`, `setMode`, `updateCamera`.

## 9. Picking and brush feedback

Pointer coordinates are mapped to normalized device coordinates and raycast through the camera. `getHit()` first intersects a mathematical sphere of radius `RADIUS`. If there is no positive front hit, it immediately returns `null`. Otherwise it raycasts visible terrain meshes and substitutes the nearest mesh hit when available.

This sphere-first gate has practical limits: elevated terrain projecting outside the base sphere's limb can be rejected before mesh raycasting, and water/terrain below the base radius is not represented by that analytic fallback. The mesh raycast also includes skirt geometry, because all selected tile triangles are eligible.

The cursor ring samples 96 directions at angular radius `brushRadius/RADIUS`, follows `field(...).surface`, and is lifted by `max(12, orbitAlt×0.0008)` meters. It disables depth testing and uses a high render order, so it can remain visible through intervening geometry. The ring rebuild allocates a fresh geometry and disposes the previous one.

An active paint gesture adds dabs and commits only on pointer release. Pointer cancellation discards uncommitted dabs. The code attempts pointer capture for consistent dragging; multi-touch gestures are not implemented.

**Source:** [game.mjs](project/src/game.mjs), `getHit`, `drawCursor`, pointer handlers.

## 10. Input contract

| Input | Current effect |
|---|---|
| Left drag in God view | Paint with the selected tool, unless Shift/Rotate is active |
| Right/middle drag | Turn orbit camera; in survey mode, look |
| Shift-left drag | Turn orbit camera |
| Rotate / pan button | Toggle left-drag orbit rotation |
| Alt-left click in God view | Pick a location and immediately enter survey there |
| Explore button | Enter survey at the current orbit direction |
| God view button | Return from survey to orbit |
| Mouse wheel | Exponentially change orbit altitude or survey height |
| `+` / `−` UI buttons | Multiply altitude by 0.7 / 1.43 |
| WASD or arrow keys in survey | Tangent movement |
| Q/E in survey | Descend/ascend |
| Shift in survey | Five-times movement speed |
| Ctrl/Cmd+S | Save the world locally |
| Ctrl/Cmd+Z | Undo |
| Ctrl/Cmd+Shift+Z | Redo |
| On-screen directional pad | Adds/removes the corresponding movement keys on pointer events |

There is no implemented `1/2/3` mode switching, bracket brush resizing, Ctrl+Y redo, Esc pause, pointer lock, remapping interface, or controller support. Those appeared as proposals in planning, not as shipped controls.

Keyboard actions are ignored while an input/textarea/select is focused. Keyup clears active keys, and window blur clears the key set. Continuous movement is not globally paused simply because another interface control is being used.

Wheel deltas are clamped to ±220 and use factor `exp(delta×0.0015)`. World-camera near/far and input changes mark terrain selection dirty, but substantial terrain work still waits for the next selection/update.

**Source:** [game.mjs](project/src/game.mjs), `zoom`, pointer handlers, key handlers; [index.html](project/index.html), control elements.

## 11. Performance and correctness priorities for continuation

The following are future tasks, not verified fixes:

1. Establish an actual WebGL screenshot and interaction baseline on named hardware.
2. Use unmodified frame timestamps for metrics; keep simulation clamping separate from FPS reporting.
3. Measure sample, allocation, mesh-build, selection, and tree-build costs independently.
4. Add worker generation and spatial edit indexing only after the current field remains reproducible in tests.
5. Replace abrupt terrain and vegetation transitions with measured LOD strategies, including cross-face validation.
6. Resolve continuous field versus visible triangle height before adding a walking avatar or physical landing.
7. Introduce safe local collision and radial movement without assuming the height-following camera is a physical controller.
8. Define context restoration and render-resource disposal for future scene reloads.

Preserving the current prototype while documenting these limitations gives the next agent a concrete starting point and avoids treating architectural intentions as completed systems.



---

*Source document: docs/06-SAVES-AND-FILE-FORMATS.md*

# Saves and file formats

This is a source-grounded description of the preserved v0.1 runtime. It distinguishes the current save contract from the broader product plan. Source references below are relative to the handoff root.

**Primary sources:** `project/src/world.mjs` (`VERSION`, `RADIUS`, `newWorld`, `makeStroke`, `compileWorld`, `validateWorld`); `project/src/game.mjs` (`storageKey`, startup restore, `save`, `exportWorld`, import handler, `replaceWorld`, `undoWorld`, `redoWorld`, `addDab`, `endGesture`).

## 1. What exists now

There are two ways to retain world state:

| Mechanism | Actual v0.1 behavior |
|---|---|
| Save button / Ctrl+S / Cmd+S | Serializes the current `world` object into one browser `localStorage` key |
| Startup restore | Reads that key, parses JSON, validates it, and uses the returned canonical object |
| Export | Downloads a pretty-printed JSON file of the current `world` object |
| Import | Reads one selected file, checks file size, parses/validates it, and replaces the current in-memory world through an undoable action |

The key is exactly `living-planet-world-v1`. This is one local slot, regardless of the world's displayed name. Saving a differently named world writes to the same key. The prototype contains no saved-world library, automatic save timer, cloud sync, multi-slot browser database, database transaction, or autosave recovery chain.

Import is not an automatic local save. After importing, the status becomes **Unsaved changes** until the player explicitly saves. Export also does not mark the local slot as saved. A user can deliberately export without overwriting the browser slot.

On startup, all parse, validation, and storage-read exceptions are swallowed by an empty `catch`. The game retains its default blank world if restore fails. That fallback currently has no explicit damaged-save warning or recovery workflow. Do not describe it as validated recovery.

## 2. Canonical world JSON

The normalized form is:

```json
{
  "version": 1,
  "radius": 100000,
  "name": "Untitled world",
  "seed": 13428,
  "generated": false,
  "sea": 0,
  "strokes": []
}
```

Property order is not a compatibility requirement. Whitespace and indentation are not meaningful. There is no binary encoding, compression, archive container, signature, checksum, or content manifest in a `.planet.json` file.

### Top-level field contract

| Field | Required on import? | Runtime acceptance | Meaning |
|---|---|---|---|
| `version` | Yes | Exactly numeric `1` | Format version; it also implicitly identifies the current implementation's generator behavior |
| `radius` | Yes | Exactly numeric `100000` | Base radius in meters |
| `seed` | Yes | Integer from `0` through `4294967295`, inclusive | Seed for deterministic terrain and tree functions |
| `generated` | Yes | Boolean | `false`: ocean-canvas baseline; `true`: procedural continental baseline |
| `sea` | Yes | Finite number from `-2000` through `2000`, inclusive | Ocean level in meters relative to the base radius |
| `name` | No | Any JSON value is accepted; strings are truncated to 80 UTF-16 code units; other types or absence become `Untitled world` | Display name and export-filename source |
| `strokes` | Yes | Array containing at most 1,600 valid dab objects | Ordered authored terrain and biome edits |

`validateWorld` returns a new object containing only those canonical fields. Unknown top-level properties are ignored and omitted. Imported strings are sliced but not trimmed. An imported empty string is retained as the name. In contrast, changing the name in the UI trims whitespace and uses `Untitled world` for an empty result; the HTML input also has `maxlength="80"`.

The sea-level UI is narrower than the imported data contract: its slider ranges from -500 m to +500 m in 10 m steps. An imported `sea` of 1,000 m is valid and remains in the world. `syncUI` clamps the slider thumb to the displayed range while the numeric output still shows the true imported value. Moving that slider later writes a value in its narrower range.

`newWorld(seed, generated)` supplies version, radius, default name, zero sea level, and an empty stroke array. It coerces its seed with `>>> 0`. It is an internal constructor, not a replacement for import validation. `validateWorld` rejects invalid input seeds instead of coercing them.

## 3. A stroke entry is one dab

```json
{
  "tool": "land",
  "d": [0, 0, 1],
  "r": 20000,
  "s": 0.85
}
```

| Field | Runtime acceptance | Meaning |
|---|---|---|
| `tool` | One of `land`, `ocean`, `raise`, `lower`, `forest`, `grass`, `desert`, `snow` | Authoring operation |
| `d` | Array of exactly three finite numbers; Euclidean length from 0.9 through 1.1, inclusive | Planet-centered direction of dab center |
| `r` | Finite number from 300 through 55,000, inclusive | Surface brush radius in meters |
| `s` | Finite number from 0.05 through 1, inclusive | Brush strength |

All four fields are required. Unknown fields on a dab are dropped. The validator copies the direction values without renormalizing them. Directions produced through `makeStroke` are normalized, but hand-authored imported directions merely need to satisfy the 0.9–1.1 length window. A non-unit accepted direction may alter the intended brush footprint; future tightening requires a deliberate compatibility decision.

The stored array preserves order. Terrain operations are evaluated sequentially by `field`; later dabs can affect the result of earlier ones. Do not sort the array by position or tool. Biome override behavior is threshold-based and is documented in `04-WORLD-GENERATION.md`.

The word `strokes` in the JSON can be misleading. One pointer drag can append many dabs. `addDab` spaces them by comparing the angular distance to approximately `0.21 × brush radius`. `endGesture` commits all dabs from that drag together. The HUD's edit count is `world.strokes.length`, so it counts dabs, not undoable user actions.

`compileWorld` derives `edge = Math.cos(r / RADIUS)` for every dab. This derived property exists in `compiled`, not in the canonical `world` that the game saves. Do not export the compiled representation as the authoritative save. Although the validator would discard an imported `edge`, stale derived values should not enter the public contract.

## 4. Import pipeline and errors

The file picker accepts `.json` and `application/json` as a browser selection hint. The handler does not depend on the filename ending in `.planet.json`, and it does not independently verify MIME type.

The actual sequence is:

1. Select the first file from the picker.
2. Reject if `file.size > 1500000` bytes. Exactly 1,500,000 bytes is allowed by this check.
3. Read `file.text()` and call `JSON.parse`.
4. Call `validateWorld`.
5. Pass the normalized object to `replaceWorld` with default history recording.
6. Recompile fields, rebuild terrain roots, clear vegetation, refresh UI, and mark unsaved.
7. Show a success toast; clear the picker value so the same file can be selected again.

Errors surfaced by the code include:

- `World file is too large` for the UI file-size gate.
- A native `JSON.parse` error for malformed JSON.
- `Unsupported or damaged planet file.` for an invalid world envelope or excess dabs.
- `Invalid terrain stroke.` for a failed dab validation.

The pure `validateWorld` function does not enforce a byte-size limit. The browser import handler owns that limit. Local-storage restore also calls the validator without a byte-size check.

## 5. Export naming and download behavior

`exportWorld` writes `JSON.stringify(world, null, 2)` to a Blob with media type `application/json`, creates an object URL, and clicks a temporary anchor. It revokes that URL after one second.

The filename is computed from the trimmed world name, replacing every run of characters outside ASCII letters, digits, underscore, and hyphen with a hyphen. If the result is empty, it uses `living-planet`. The suffix is `.planet.json`.

Examples:

| World name | Download filename |
|---|---|
| `My First World` | `My-First-World.planet.json` |
| `Island_01` | `Island_01.planet.json` |
| Empty imported name | `living-planet.planet.json` |

The **World file exported** toast confirms that the code initiated a download. It does not inspect the browser's download outcome or verify bytes on the user's disk.

## 6. What persists and what does not

| State | Serialized now? | Reconstruction or limitation |
|---|---|---|
| Base radius, seed, continental-generation flag | Yes | Used by the canonical field |
| Sea level | Yes | Changes visible surface and biome eligibility |
| Terrain and biome dab sequence | Yes | Replayed by sampling |
| Name | Yes | Name and export filename |
| Generated terrain meshes, vertex colors, normals | No | Rebuilt from the field |
| Procedural tree positions and appearance | No individual records | Recomputed using seed, fixed grid, biome and height; reproducibility depends on the same algorithms |
| Tree removal, planting, per-tree state | Not implemented | There is no exception layer |
| Orbit camera, survey location, heading and altitude | No | Default camera values are restored on launch |
| Current mode | No | Launch starts in God/orbit mode |
| Sun angle | No | Launch defaults to 45° |
| Brush tool, radius and strength | No | Launch defaults to land, 20 km, 85% |
| Undo/redo | No | In-memory snapshots only |
| Bookmarks, character state, world time | Not implemented | Reserved for future work; not hidden in this file format |
| Generator/content versions separate from format | No | Only `version: 1` exists |

The current save includes enough state for the current terrain and vegetation algorithms to reconstruct the edited world. It does not promise compatibility with an altered `hash`, noise function, biome rule, tree grid, or species mapping. The next agent should retain a v1 compatibility evaluator or introduce an explicit migration when those semantics change.

## 7. Undo and redo semantics

`replaceWorld(next, true)` pushes a deep copy of the current canonical world onto `undo`, trims it to 35 entries, and clears `redo`. It then replaces the world and rebuilds dependent caches. Brush commits, Generate, Blank ocean, sea-level changes, and Import all use this path.

Undo moves the current world to `redo` and restores the latest `undo` snapshot without recording another action. Redo does the reverse. Both mark the restored world **Unsaved changes**, even if it matches a previously saved world. The code does not compare state digests to the local slot.

Name changes write directly to `world.name`; they do not create their own undo action or clear the redo stack. Sun and camera changes also bypass world-history snapshots. Undoing a previous world action can restore the name stored in that older snapshot. The behavior is worth preserving in characterization tests before revising it.

There is no persistent operation journal. Exporting a world serializes the current world only, not the snapshots or logical boundaries between past brush drags.

## 8. Schema supplied with this handoff

`schemas/planet-v1.schema.json` describes the JSON values the unchanged importer accepts. It intentionally allows optional/non-string/overlength `name` values because the runtime normalizes those cases. It also allows extra properties because the importer drops them.

The schema covers structure, exact version/radius, numeric bounds, tool names, array lengths, and the 1,600-dab maximum. It does **not** fully replace `validateWorld`:

- Standard JSON Schema cannot directly calculate `Math.hypot(d[0], d[1], d[2])` in the required range.
- Name truncation/defaulting and unknown-property removal are transformation rules.
- File-byte limits belong to the browser import handler.
- JSON parsing and JavaScript finite-number handling remain part of the runtime boundary.

Run both a schema check and the runtime validator when building importer tooling. Avoid presenting schema acceptance alone as proof that a planet can be loaded.

## 9. Included sample worlds

The examples are newly authored documentation fixtures generated from the preserved `newWorld` and `makeStroke` functions. They are **not** recovered user saves, screenshots, or evidence of rendered gameplay.

| File | Purpose |
|---|---|
| `examples/blank-ocean.planet.json` | Named blank ocean world using seed 13428 |
| `examples/generated-world.planet.json` | Named procedural world using seed 17; no authored dabs |
| `examples/painted-island.planet.json` | Small documented island/forest fixture centered near the default orbit direction; layered land, raise, forest, and clearing dabs |

The painted fixture uses direction coordinates and can be imported without setting a camera. It is not an assertion about how attractive the generated scene looks. Use it as a repeatable beginning for future browser testing.

During handoff preparation, all three sample files passed the unchanged `validateWorld` after a JSON round trip and passed the supplied Draft 2020-12 schema. The painted fixture's center is approximately 14.3239° N, 26.9290° E. The preserved field reports forest at approximately 1,073.385 m terrain elevation there. A 121-cell sample around that point yielded 89 deterministic trees. These are CPU data checks, not rendering or visual-quality results.

## 10. Recommended next persistence work

Keep v1 loading and the original fixtures intact while adding:

1. Explicit generator and content versions, with compatibility tests.
2. Named slots, bookmarks, and camera/mode state under a new documented version.
3. Autosave, previous-good snapshots, visible restore errors, and failure recovery tests.
4. A spatial edit representation or compacted snapshots once dab replay becomes a measured bottleneck.
5. Stable object exceptions if the player gains individual planting or tree-removal tools.

These are backlog items, not claims about v0.1. The full current source is the authority for what the handoff actually preserves.



---

*Source document: docs/07-CONTROLS-AND-USER-FLOWS.md*

# Controls and user flows

This is the v0.1 behavior visible in `project/index.html` and implemented by the event handlers in `project/src/game.mjs`. It supersedes proposed control mappings in the historical planning document. It describes code behavior; full rendered interaction testing remains a separate acceptance gate.

## 1. Current modes

**God view** is the internal `orbit` mode. The camera looks inward toward the planet. It is the mode for painting and turning the globe.

**Explore** is the internal `survey` mode. This is a terrain-following free camera. It has no visible bird, animal, landing behavior, rigid-body collisions, or creature animation. Survey altitude is measured above the field's `surface`, which is the greater of terrain height and sea level.

## 2. Mouse and keyboard map

| Action | Actual control |
|---|---|
| Paint selected tool | Left-click or left-drag on the planet in God view; release to commit |
| Rotate globe | Right-drag, middle-drag, Shift + left-drag, or enable Rotate / pan and left-drag |
| Toggle rotation tool | Rotate / pan button; choosing a brush disables this toggle |
| Zoom orbit camera | Mouse wheel, + button, or − button |
| Explore a chosen surface location | Alt + left-click on a hit point in God view |
| Explore the current facing region | Explore button; the starting direction is the orbit camera's radial direction |
| Return to globe | God view button |
| Look in survey mode | Drag in the viewport; the code accepts left, middle, or right pointer buttons |
| Move in survey mode | W/A/S/D or arrow keys |
| Ascend / descend | E / Q |
| Boost horizontal travel | Hold left or right Shift |
| Change survey altitude | Mouse wheel, + button, or − button |
| Save local slot | Save button, Ctrl+S, or Cmd+S |
| Undo | Undo button, Ctrl+Z, or Cmd+Z |
| Redo | Redo button, Ctrl+Shift+Z, or Cmd+Shift+Z |
| Import / export | Corresponding buttons |

There are no implemented `1/2/3` mode shortcuts, Space action, Ctrl+Y redo, bookmark key, pause menu, key-remapping UI, or pointer-lock mode. Those appeared as proposals in earlier planning and must not be represented as current features.

Keyboard shortcuts are ignored while an input, textarea, or select element has focus. If a shortcut appears inactive immediately after adjusting a slider or renaming the world, click the viewport first. Survey movement keys are tracked in a set; keyup, a window blur, and mode changes clear appropriate input state.

## 3. First session

1. Launch the source project or standalone prototype with its required dependency available.
2. On first launch, start from the default blank ocean world. If a valid local slot exists for that page origin, it is restored instead.
3. Select Land. Default brush radius is 20 km and strength is 85%.
4. Click or drag across the globe. The brush ring follows the hit point; new geometry is committed after pointer release.
5. Select Raise for peaks or Forest to paint eligible exposed terrain.
6. Rotate or zoom to inspect the result.
7. Alt-click the region you want to visit, or press Explore to enter survey at the current facing direction.
8. Survey begins 3,200 m above sampled surface. Use Q or the wheel to descend; WASD moves along the sphere.
9. Return to God view, enter a name, click Save, and Export a portable copy.

The default 85% Land dab does not mean “raise every point in the ring fully above water.” Falloff and blending vary across the footprint. Multiple overlapping dabs may be needed. Biome paint does not create land, and shoreline/water eligibility rules can prevent a biome override from appearing.

## 4. World actions

| Action | What changes |
|---|---|
| Generate | Chooses a new random unsigned 32-bit seed, sets the procedural generation flag, clears authored dabs, and preserves current name and sea level |
| Blank ocean | Preserves seed and name, sets ocean-canvas generation, clears dabs, and resets sea level to zero |
| Sea slider | Commits a world replacement at slider change; world history records it |
| Sun slider | Changes the light directly; does not modify the saved world or enter undo history |
| Rename | Trims input and updates name directly; does not create a distinct undo step |
| Import | Replaces in-memory world through the normal history path; does not automatically save it |

Generate, Blank ocean, and Import are immediately applied and undoable within current in-memory history. There is no confirmation dialog or persistent pre-change snapshot. Export a copy before extensive experimentation.

## 5. Exploration movement

Entering survey resets its height to 3,200 m, pitch to -0.24 radians, and yaw to 0.25 radians. Leaving survey computes new orbit latitude/longitude from the survey direction and places the orbit camera above that region. It does not restore the exact previous orbit distance.

Survey height is clamped to 3–60,000 m above sampled surface. Its horizontal speed depends on altitude: `22 + 0.075 × surveyHeight` meters per second before the Shift multiplier of five. Ascending and descending also accelerate with altitude. These are free-camera controls, not biological bird speeds or a flight simulation.

The camera can pass through trees because there are no obstacle colliders. Its surface-height adjustment is sampled each frame; this is not a swept physical collision test. Use the free camera to inspect terrain, and reserve claims about safe animal movement for a later controller.

## 6. Editing input details

Pointer down captures a gesture. Paint dabs accumulate while the pointer moves sufficiently far from the previous dab. Pointer up commits all dabs from that gesture as one undoable world replacement. Pointer cancellation drops the uncommitted gesture. Right-click context menus are prevented in the viewport.

The supported brush-radius range is 0.3–55 km in 0.1 km UI increments; strength is 5–100%. The world has a 1,600-dab cap. At the cap, further dabs are omitted and a completed paint action can show a limit toast. Undo removes an action's dabs and frees capacity.

## 7. HUD and responsive controls

The bottom strip shows mode, altitude, latitude/longitude, visible terrain tile count, nearby-tree count when applicable, save-status text, and a smoothed frame-rate estimate. Frame rate is an informational display, not a recorded benchmark.

On narrow layouts the Tools button can collapse the authoring panel, and survey offers an on-screen movement pad corresponding to W/A/S/D and E/Q. Zoom also has +/− buttons. This is responsive scaffolding, not proof of mobile performance or comprehensive touch-camera support. There is no pinch-to-zoom implementation in the current code.

During survey the authoring panel is hidden. Returning to God view reveals it according to its existing collapsed state. Status toasts are transient. No tutorial flow is automatically completed or tracked.

## 8. Useful repeatable acceptance flows

Use the example JSON fixtures supplied with the handoff for future browser tests:

1. **Create and return:** import the blank fixture, paint Land/Forest, save, reload, and compare canonical world data.
2. **Portable world:** import the painted-island fixture, export, parse the download, and compare normalized world state.
3. **Undo boundaries:** make a multi-dab drag, verify dab count increased, undo once, and verify the whole drag was removed.
4. **Mode continuity:** enter survey at an Alt-clicked target, travel, return to God view, and verify the facing region follows the final survey position.
5. **Input focus:** focus the name field and confirm movement/save hotkeys do not leak into normal typing; return focus to the viewport and confirm shortcuts work.
6. **Sea-range mismatch:** import a valid world with sea level outside the slider's ±500 m range, inspect the displayed value, and characterize the first slider edit.

These are proposed test steps. This document does not claim that the browser workflows were executed during handoff preparation.



---

*Source document: docs/08-PROVENANCE-AND-PACKAGE-CONTENTS.md*

# 08 — Source provenance, variants, and package contents

## Canonical project selection

The complete `Living_Planet_Source_v0.1.zip` from the prior build contains eight project files. Those members were extracted into `project/` and checked byte for byte against the original archive. No runtime source was edited while producing this handoff.

| Canonical file | Role |
|---|---|
| `project/package.json` | Version, ES-module mode, start/test scripts, pinned Three.js dependency |
| `project/server.mjs` | Loopback HTTP server |
| `project/index.html` | Current DOM and local module entry |
| `project/src/style.css` | UI layout and styling |
| `project/src/world.mjs` | World definition, generation, brushes, colors, tree identities, save validator |
| `project/src/game.mjs` | Renderer, terrain and vegetation management, cameras, editing, UI, persistence |
| `project/tests/world.test.mjs` | Nine original CPU world-model tests |
| `project/README.md` | Original build readme, retained as historical documentation |

The comparison record is `verification/ORIGINAL-SOURCE-COMPARISON.json`. It lists each file's exact SHA-256 and size. `MANIFEST.json` covers the full handoff snapshot, including new documentation and dependency artifacts.

## Why there are multiple HTML files

The user supplied metadata for two separately saved `index.html` files in addition to the complete source ZIP. Both were recovered and retained, with explicit labels to avoid choosing an older entry point accidentally.

| Artifact | Identity and use |
|---|---|
| `project/index.html` | Canonical entry point from the source ZIP; 4,827 bytes |
| `originals/extra-index-a/index.html` | Exact duplicate of the canonical entry point |
| `originals/extra-index-b/index.html` | Earlier 4,527-byte variant; preserved for provenance, not the current entry point |
| `originals/extra-readme/README.md` | Exact duplicate of the README inside the source ZIP |
| `prototype/Living_Planet_v0.1.html` | Original 40,706-byte combined HTML with CDN imports |
| `prototype/Living_Planet_Offline.html` | New packaging derivative with the same game code and embedded pinned renderer module |

The older index lacks the separate zoom buttons, Rotate/pan control, and save-status HUD element. Its text also predates the current Alt-click hint. Replacing the canonical entry point with that older file would leave DOM bindings in the current game module without required elements.

The single-file prototype is a distribution format, not an independent implementation. During assembly, the canonical world module (with export keywords removed), game body (with its two imports removed), and CSS were checked against the original standalone and rebuilt forms. Results are in `verification/STANDALONE-BUILD-CHECKS.json`.

## Retained reference material

`references/Original-Planet-Visual.png` is the original user-provided globe image. It remains the visual grounding for the game's mood and world character.

`references/Original-Planning-Document.md` is the earlier design/build plan. Its useful principles include one persistent planet, stable vegetation, staged development, and reliable saves. Its Unreal recommendation and proposed 250/1,000 km sizes were superseded by the user's later Three.js and 100 km decisions. Some of its proposed features are not in v0.1. Read current scope and actual code before interpreting it.

No full chat export or unrelated user context is included. The concise prompt and scope document retain the game-specific decisions needed for continuation.

## Dependency provenance

The handoff includes the exact `three@0.160.1` npm archive, which was unavailable in the earlier authoring environment but downloaded successfully during this assembly. It was checked against npm's reported SHA-512 integrity, installed using npm's offline mode in a separate test copy, and imported in Node to confirm revision 160 and the required exported classes.

This solves dependency distribution for the current baseline. It does not independently establish GPU compatibility, frame rate, or browser behavior. The verification report lists those distinctions. Retain the package license and any applicable notices when redistributing it.

## What changed in this handoff

Added documentation, project instructions, a continuation prompt, JSON schema, three example worlds, integrity/validation utilities, a standalone packaging utility, the offline HTML derivative, verification records, and the pinned dependency archive. The authoritative game's eight files remain unchanged.

## Releasing a later version

Keep the original artifacts as a baseline. Commit game changes in the canonical source, record a new application version when appropriate, and separately identify save/generator compatibility. Regenerate standalone distributions from source and refresh the manifest. A changed manifest should describe a new release snapshot rather than quietly invalidating this handoff's evidence.

For a clean future Git repository, keep useful source, docs, fixtures, and dependency metadata. Decide whether to keep the large vendored archive and original reference copies in the main repo or attach them to a release. Do not add installed `node_modules/`, browser profiles, credentials, or temporary benchmark captures by accident. The supplied package itself is a handoff artifact, not proof of an existing remote repository.



---

*Source document: docs/09-KNOWN-ISSUES.md*

# Known issues, limitations, and review priorities

## Read this before changing the prototype

This handoff preserves the approved v0.1 implementation. The user called it a solid prototype and requested documentation for a new agent. That is useful product feedback; it is not a recorded browser, hardware, performance, or release-certification test.

The findings below come from static inspection of the bundled source. They distinguish behavior that follows directly from the code from visual outcomes that still need a browser reproduction. No gameplay code was changed during this review.

The earlier authoring environment could not download Three.js. During handoff preparation, the parent agent recovered the official pinned `three@0.160.1` package. Dependency recovery removes that particular blocker; it does not by itself prove that the renderer or every interaction has been tested. Refer to the bundle's verification records for any subsequently executed checks.

### Evidence and priority labels

| Label | Meaning |
|---|---|
| **Confirmed code behavior** | Directly established by the current source; a particular visible symptom may still need a browser recording. |
| **Static risk / reproduce** | A credible failure path identified by inspection, without an executed end-to-end reproduction in this review. |
| **Scope limit** | Intentionally absent or incomplete functionality, rather than a regression. |
| **P1** | Resolve or explicitly bound before the next dependable playable milestone. This does not mean every item is a currently observed crash. |
| **P2** | Important correction or refinement after the baseline can be reproduced. |
| **P3** | Follow-on polish or scope expansion. |

## Priority overview

| ID | Priority | Finding | Evidence |
|---|---|---|---|
| LP-01 | P1 | End-to-end WebGL quality and performance need a recorded baseline | Verification gap |
| LP-02 | P1 | Editing replaces the entire terrain cache, with a possible empty-terrain interval | Confirmed code behavior |
| LP-03 | P1 | Sampling the continuous height field does not establish collision with visible triangles | Static risk / scope limit |
| LP-04 | P1 | Generation work can block the main thread; nominal budgets are soft | Confirmed code behavior |
| LP-05 | P1 | One manual save slot, silent restore failure, and no recovery copy | Confirmed code behavior |
| LP-06 | P2 | Mountain silhouettes outside the base sphere cannot be picked | Confirmed code behavior |
| LP-07 | P2 | FPS display cannot reveal the full size of long frame stalls | Confirmed code behavior |
| LP-08 | P2 | Weak biome paint can do nothing or mask a prior override | Confirmed code behavior |
| LP-09 | P2 | Imported near-unit brush directions are accepted without normalization | Confirmed code behavior |
| LP-10 | P2 | Camera heading near poles needs validation | Static risk / reproduce |
| LP-11 | P2 | LOD and vegetation changes are abrupt; topology and smooth transitions are unfinished | Confirmed code behavior; visual severity unmeasured |
| LP-12 | P2 | Atmospheric appearance changes abruptly with camera mode/altitude | Confirmed code behavior; art judgment pending |
| LP-13 | P2 | Input, responsive layout, and context loss need targeted checks | Verification gap and scope limits |
| LP-14 | P2 | Source and standalone HTML can diverge during future development | Maintenance risk |

## LP-01 — Establish a reproducible visual baseline

**Why it matters:** The nine existing tests import `world.mjs`; they do not initialize Three.js, load assets, construct GPU buffers, exercise DOM events, or display a frame. A green unit-test run therefore cannot establish that the complete game starts or looks correct.

**Required evidence:** Run the source project with the pinned dependency, capture the blank globe, a seeded globe, an edited globe, and near-ground forest. Exercise the full paint → explore → export → restart → import journey. Record browser version, OS, CPU, GPU, resolution, device-pixel ratio, console errors, and actual frame timings.

**Source:** [world tests](project/tests/world.test.mjs); [entry point](project/index.html); [renderer](project/src/game.mjs).

## LP-02 — Edits discard every terrain mesh

`replaceWorld()` calls `resetTiles()`. The reset disposes all cached terrain geometry, empties `visible`, creates six root meshes with `visible = false`, and sets `dirty`. The frame loop does not call `selectTiles()` until its `now - lastSelect > 180` condition is satisfied.

Consequently, an edit can leave no visible terrain until the next selection pass—up to roughly that scheduling interval, in addition to generation work. The same path applies to painting, undo/redo, sea-level changes, Generate, Blank ocean, and Import. The reset also discards every tree patch.

**Reproduction:** Capture a frame-by-frame recording while painting short strokes on a generated planet, then repeatedly undo and redo. Look for the surface or forest disappearing and returning. Repeat with many saved strokes, where regeneration is more expensive.

**Repair direction:** Keep a valid coarse parent representation visible while replacement meshes are prepared. Start with a coherent immediate root fallback; then invalidate only affected regions and ancestor summaries. Preserve operation ordering and undo behavior.

**Acceptance:** There is never a frame with the whole terrain absent because an edit was committed. New geometry and its derived vegetation refer to a coherent world revision.

**Source:** `replaceWorld`, `resetTiles`, `meshFor`, `tick` in [game.mjs](project/src/game.mjs).

## LP-03 — Ground clearance is sampled, not physically resolved

The survey camera is placed at `RADIUS + field(...).surface + surveyHeight`, with a minimum `surveyHeight` of 3 m. That is continuous radial field sampling. The rendered surface consists of finite triangles at the currently available LOD. No physics engine, triangle collision, swept movement, tree collision, or landing-readiness system exists.

At a local valley or rough feature, a coarse triangle can lie above the sampled height; elsewhere it can lie below it. A camera that is mathematically above the field can therefore still intersect or float relative to the visible surface. Terrain edits and regenerated LODs can also produce abrupt changes in camera height. These outcomes need visual reproduction; the absence of physical collision is confirmed.

**Reproduction:** Descend to 3–10 m over rugged edited terrain. Move across detail boundaries, slopes, shorelines, and a cube-face edge. Compare the reported altitude with the visible surface. Raise or lower terrain near the previous survey location and return.

**Repair direction:** Define the supported surface-clearance contract and share terrain samples between rendered geometry and local collision. Require destination readiness before landing. Add a walking animal only after grounding and traversal have a deliberate collision solution.

**Source:** `updateCamera`, `meshFor`, `selectTiles` in [game.mjs](project/src/game.mjs); `field` in [world.mjs](project/src/world.mjs).

## LP-04 — Streaming budgets do not bound every expensive operation

`processTiles()` builds at most four queued tiles per invocation and checks elapsed time against 10 ms **after** each tile. One tile can itself exceed that allowance. `resetTiles()` builds all six roots synchronously. `selectTiles()` may create missing ancestor meshes synchronously through `ensure(t, true)`.

Every terrain sample scans all saved strokes. Each brush cursor rebuild samples 96 points, allocates new geometry, and runs again every third frame while active. Tree-patch construction is also synchronous. These costs increase with stroke count and nearby detail.

The `MAX_VISIBLE = 300` condition governs whether a node splits; it is not an exact final-leaf cap because recursion can still emit pending sibling nodes. `MAX_CACHE = 420` is a pruning target, not a hard allocation boundary: roots, visible items, and queued items are protected, and queue processing occurs after selection. Do not advertise either constant as a proven maximum memory budget.

**Reproduction:** Profile a clean seed, then 100, 500, and near-limit edit dabs; measure paint commit, undo, low flight, and tree entry. Capture frame-time percentiles and individual stalls rather than only the HUD number.

**Repair direction:** Add real timing counters; preserve coarse geometry; spatially index edits; budget and cancel generation work; then move appropriate pure generation into workers with world-revision checks. Avoid changing noise or placement identity merely to make a benchmark faster.

**Source:** `field` in [world.mjs](project/src/world.mjs); `processTiles`, `ensure`, `selectTiles`, `resetTiles`, `drawCursor`, `treePatch` in [game.mjs](project/src/game.mjs).

## LP-05 — Persistence is a prototype single-slot system

The only local slot is `living-planet-world-v1`. Saving is manual. Startup parses and validates that value, but the catch block silently falls back to a blank world on failure. A later Save can overwrite the unreadable original. There is no automatic recovery copy, explicit corrupted-save dialog, autosave schedule, slot library, multi-tab conflict check, or before-unload reminder.

Saved state covers the world definition, not camera position, sun angle, undo history, bookmarks, characters, or time. `VERSION = 1` is the compatibility marker; the file has no independent generator-version field. Changes to generation algorithms therefore need a deliberate compatibility policy.

**Reproduction:** Save an edited world and restart. Separately, in a disposable browser profile, put invalid JSON in that slot and reload. Check that no stored production/user world is endangered during this test. Exercise a storage write failure and export as the fallback.

**Repair direction:** Keep portable exports working; add visible restore errors and an untouched recovery copy before overwriting failed data; introduce snapshots/slots and generator compatibility deliberately. Browser storage and downloads require separate verification. The export toast reflects an initiated download, not confirmation that the user has retained the file.

**Source:** startup storage load, `save`, `exportWorld`, import handler in [game.mjs](project/src/game.mjs); `VERSION`, `validateWorld` in [world.mjs](project/src/world.mjs).

## LP-06 — Terrain picking is gated by the base sphere

`getHit()` first intersects the ray with a sphere of radius exactly 100,000 m. If that ray misses, the function returns before checking visible terrain meshes. A ray can hit a mountain silhouette, or an elevated sea surface near the limb, while missing that smaller sphere.

**Reproduction:** Raise a peak near the visible planet edge and try to paint the part extending beyond the base-sphere silhouette. Repeat after increasing sea level. Compare a visible mesh ray hit with the tool's actual response.

**Repair direction:** Query eligible visible terrain first or use a conservative bounding sphere for broad-phase picking. Keep a carefully defined fallback for unavailable close geometry. Avoid allowing hidden terrain skirts to become the authoritative surface hit.

**Source:** `getHit` in [game.mjs](project/src/game.mjs).

## LP-07 — The HUD hides very slow frames

`tick()` clamps `dt` to at most 0.05 seconds for movement, then derives the FPS sample from `1 / dt`. Any longer frame therefore contributes a sample of 20 fps rather than its actual frame rate. The displayed value is additionally smoothed. This is a confirmed metric limitation, not evidence that the game reaches 20 fps on a particular machine.

**Repair direction:** Keep a bounded simulation step if desired, but measure frame timing from a separate unclamped interval. Track percentiles, long tasks, tile-build duration, and queue size. Label the existing number as a rough indicator until corrected.

**Source:** `tick` in [game.mjs](project/src/game.mjs).

## LP-08 — Weak biome paint has unexpected threshold behavior

In `field()`, a biome dab becomes the candidate override when its influence `a > 0.2`. The final override is applied only if the candidate weight `> 0.22`. As a result, biome brush strengths at or below 22% have no visible biome effect at their center. A later dab whose local influence is between 0.2 and 0.22 can replace an earlier strong candidate, after which the final check applies neither candidate and falls back to the automatic biome.

**Reproduction:** Paint a strong forest override on dry land, then overlap it with a 21% biome stroke. Inspect points in the overlap and transition ring. Compare with the automatic biome at those positions.

**Repair direction:** Decide whether biome tools are categorical overrides or weighted blends. Use one consistent threshold and preserve the previous valid override when a new weak contribution does not qualify. Keep the original v1 interpretation available when changing persisted-world semantics.

**Source:** biome branches and final override in `field` in [world.mjs](project/src/world.mjs).

## LP-09 — Import accepts directions that the field assumes are unit length

`validateWorld()` permits a brush-direction norm from 0.9 through 1.1 and copies the vector unchanged. `makeStroke()` normalizes directions for UI-created strokes, but import does not. Dot-product brush tests assume unit directions. For example, an accepted imported direction `[0, 0, 0.95]` cannot reach the edge threshold of a sufficiently small brush, so that stroke may have no effect anywhere.

**Repair direction:** Normalize accepted near-unit directions during import, or require a much tighter declared unit-length tolerance. Define migration behavior rather than silently modifying old hand-authored files. Add a targeted validation/semantic test.

**Source:** `makeStroke`, `validateWorld`, `compileWorld`, `field` in [world.mjs](project/src/world.mjs).

## LP-10 — Polar heading continuity is unproven

`basis()` derives east from world-Y crossed with the radial normal and substitutes a fixed axis very near a pole. Survey yaw is stored against that freshly computed basis. As a route passes a pole, the local compass frame can change abruptly. Orbit latitude is clamped away from the exact pole, but survey travel is not.

**Reproduction:** Travel toward and across each pole at low and high survey altitudes while recording the heading, camera roll, and movement direction. Test a path slightly offset from the pole too. A unit-length position vector alone is not proof of smooth orientation.

**Repair direction:** Preserve a transported tangent orientation, or explicitly define and test the desired compass behavior. Confirm that the fix does not change global world coordinates or tree identities.

**Source:** `basis`, `updateCamera`, `setMode` in [game.mjs](project/src/game.mjs).

## LP-11 — LOD and forest presentation are still coarse

The terrain switches from a parent to its children when all children are cached. It has downward skirts, but no geomorph, hysteresis band, neighbor-level balancing, cross-patch normal sharing, or explicit collision stitching. Shared sample positions help consistency; they do not guarantee crack-free shading or smooth animation at unequal LODs.

The horizon expression gates refinement, not full planet-patch visibility. Back-facing regions retain coarse representatives. Trees disappear above a 1,300 m clearance threshold. Below it, up to four patches are built per vegetation update, and only the nearest 75 selected patches are kept; there is no canopy-proxy transition between orbit biome color and individual conifers.

**Checks:** Descend and ascend repeatedly over the same forest; move sideways across an LOD boundary; inspect cube-face corners and steep ridges. Confirm that coverage and geography stay consistent even where visual detail changes abruptly.

**Winding review:** The six `faceDirection()` mappings paired with top-surface indices `(a, b, c)` and `(b, e, c)` have outward orientation by inspection. This review found no basis for claiming that all terrain faces are inverted. Still verify all faces and skirts in wireframe and a normal-debug material before making global winding changes.

**Source:** `faceDirection` in [world.mjs](project/src/world.mjs); `meshFor`, `selectTiles`, `updateTrees` in [game.mjs](project/src/game.mjs).

## LP-12 — Atmosphere and sunlight are presentation controls

The atmosphere is an additive limb sphere. It is toggled according to absolute altitude above the base radius (`> 3,500 m`), while the survey background tint uses height above the local surface. Switching modes or crossing thresholds may create visible jumps. There is no depth fog, volumetric cloud system, physically simulated sky, shadow-map setup, or saved time-of-day state.

The directional sunlight direction stays fixed in the global coordinate frame as the camera-relative origin changes. An unshifted directional light and target are not, by themselves, proof of a floating-origin lighting bug: their difference vector remains constant. Test lighting visually rather than automatically adding origin translation to one of them.

**Acceptance:** Any replacement sky system must retain readable terrain and the approved color mood at orbit, mountain height, and forest-floor views. Save daylight separately only when that is an intentional format feature.

**Source:** atmosphere material, `setSun`, `updateCamera`, renderer setup in [game.mjs](project/src/game.mjs).

## LP-13 — Input and browser lifecycle gaps

- Brush strokes append dabs from incoming pointer positions; there is no interpolation across a large gap between pointer events. Fast small-brush drags may leave gaps.
- There is one global `gesture`. Multi-pointer authoring and mixed touch/mouse behavior are not defined.
- Keyboard movement ignores new keydown events in inputs, but the animation loop is not a general pause/menu system.
- `blur` clears keys, which helps prevent stuck movement; it does not establish every pointer-capture/cancel case.
- Context loss shows a toast and asks the player to save and refresh. Automatic GPU restoration is not implemented.
- Responsive CSS and a touch movement pad exist, but keyboard-free import/export, tall/short layouts, and all touch gestures require a real-device or browser pass.

**Source:** pointer and keyboard handlers, `endGesture`, context-loss listener in [game.mjs](project/src/game.mjs); [style.css](project/src/style.css).

## LP-14 — Keep the two deliverable forms synchronized

The project imports separate modules; the standalone HTML embeds copies of world and game code and loads Three.js from a CDN. Editing one does not automatically edit the other. Treat `project/` as the development source, regenerate the standalone through a reproducible step, and compare behavior and declared versions before releasing either.

An exact library version is pinned in the original package manifest, but the original source has no lockfile or desktop installer. Any lockfile, vendor archive, generator, or packaging helper added during this handoff is supplemental tooling, not evidence that the untouched v0.1 was already built with it.

**Source:** [package.json](project/package.json), [index.html](project/index.html), [standalone prototype](prototype/Living_Planet_v0.1.html).

## Explicit scope limits

The current camera is survey flight. It is not a bird avatar, a walking animal, or a physical flight model. Water is a sea-level surface with depth-based coloring. Terrain has one radial surface height. There are no caves, rivers, dynamic ecology, multiplayer, character animation, bookmark system, cloud saves, or Electron build in the baseline runtime. These should remain clearly described as future work until implemented and verified.

## The next agent's first three tasks

1. **Reproduce and preserve the current experience.** Install the pinned dependency, record a browser baseline, run the existing tests, and retain an exported painted world. Fix startup/runtime blockers if observed without redesigning the approved UI.
2. **Make terrain travel and edits dependable.** Measure real frame timing; repair full-reset visibility, picking, and any demonstrated LOD/ground-clearance issue. Keep the 100 km radius and deterministic world contract. Add workers and regional invalidation only against measured costs.
3. **Protect saved work before enlarging the feature set.** Add explicit corrupted-save handling and recoverable snapshots, tighten import semantics, and establish generator compatibility. Then introduce the bird/animal journey on that stable foundation.

Use the test gates in [10-TESTING-AND-ACCEPTANCE.md](docs/10-TESTING-AND-ACCEPTANCE.md) to close findings. Do not turn this audit into a wholesale rewrite or claim every possible symptom has already been observed.



---

*Source document: docs/10-TESTING-AND-ACCEPTANCE.md*

# Testing and acceptance guide

## 1. Evidence boundaries

The original prototype contains nine Node tests of the world-data module. The parent agent reran them during handoff preparation using Node **24.22.3** and npm **11.19.1**, reporting **9 passed, 0 failed**. Treat the raw verification log included by the parent as the execution record; this document's author performed a separate static review and did not execute browser gameplay tests.

The earlier build reported a standalone dependency-error-screen test and JavaScript syntax checks, while actual 3D rendering was blocked by unavailable dependencies in that environment. The pinned Three.js package has now been recovered for this handoff. A recovered package is not a rendered-game test. Any later WebGL checks must be described by their actual scope and evidence.

The user's positive prototype feedback should guide preservation of the experience. It supplies neither a named hardware benchmark nor an exhaustive acceptance record.

## 2. Reproduce the baseline

Work from `project/`, leaving `originals/` intact. Use the bundle's setup instructions for the local or offline dependency route. The original project has one runtime dependency, `three@0.160.1`, and no Vite/TypeScript build step.

```bash
cd project
node --version
npm --version
npm test
node --check src/world.mjs
node --check src/game.mjs
node --check server.mjs
npm start
```

Install the dependency according to the handoff setup before the browser step. `npm test` does not itself need Three.js because it imports only `world.mjs`.

The development server binds to loopback and normally uses port 5173. Open the URL it prints in a WebGL-capable desktop browser. Use a disposable test profile for destructive storage or corruption scenarios. Do not erase the user's existing browser save as a test setup shortcut.

For every test session record:

- Date, package/source revision or SHA-256 manifest, and any local changes.
- OS, browser and version, CPU, GPU, RAM, and graphics-driver information where available.
- Viewport size, device-pixel ratio, browser zoom, and power mode.
- Seed, `generated` flag, sea level, stroke count, and the exported fixture used.
- Console errors/warnings and whether a screenshot, video, or performance trace exists.
- Test ID, expected behavior, actual behavior, result, and unresolved limits.

## 3. What the nine existing tests prove

Source: [project/tests/world.test.mjs](project/tests/world.test.mjs).

| Test name | Coverage | What it does not prove |
|---|---|---|
| `100 km radius and ocean-covered blank world` | Radius constant, calculated surface area, and sampled blank-ocean field | A rendered globe or complete exhaustive coverage |
| `painting changes geography and can restore ocean` | Land, raise, forest, and ocean behavior at a chosen direction | DOM strokes, ray picking, brush preview, or mesh updates |
| `paint stroke is localized on a sphere` | An opposite-side sample remains unchanged | Every boundary point or all brush sizes |
| `seeded terrain deterministic and contains land and sea` | Matching canonical field results for the same seed across a sampled grid | GPU determinism, performance, or future generator compatibility |
| `neighbor cube faces use the same global surface and agree at shared vertices` | Selected shared face-edge coordinates and field equality | Every cube edge/corner, normals, mesh winding, unequal-LOD cracks, or collision |
| `coarse and fine tiles share exact common sample coordinates` | Matching samples for one parent/child arrangement | Smooth LOD transitions, worker ordering, or rendered triangle interpolation |
| `face projection inverts the cube sphere` | Three interior coordinates on each face round-trip | Full boundary/pole input behavior |
| `versioned save round trip keeps terrain and tree identity` | Serialization/validation preserves sampled geography and tree IDs | Browser storage, file picker/download behavior, camera persistence, or migrations |
| `invalid or unsupported save rejected` | A wrong radius, wrong version, and one malformed stroke are rejected | Every validator branch, file-size handling, failure recovery, or normalized-direction semantics |

Keep these tests. They validate useful invariants without requiring a GPU. Expand them only to cover concrete discovered risks; avoid tests that simply copy the implementation's current formula and call that correctness.

## 4. Browser acceptance matrix

These are **tests to execute**, not claims that v0.1 passes them. `P1` and `P2` refer to the issues documented in [09-KNOWN-ISSUES.md](docs/09-KNOWN-ISSUES.md).

### A. Start and create

| ID | Action | Required result / evidence |
|---|---|---|
| B01 | Start from a clean test origin and load the source project | Loading overlay disappears; globe and controls render; no uncaught errors. Capture a screenshot. |
| B02 | Load the standalone with its dependency reachable | Same baseline controls and world behavior. Record CDN/origin differences; do not assume shared saves. |
| B03 | Block the dependency in a disposable test | A readable startup failure appears, without a false success state or endless unlabeled spinner. |
| B04 | Generate a seeded world, export it, restart, and import | Repeatable continent, mountain, and biome layout. Capture before/after at the same sampled locations. |
| B05 | Select Blank ocean after edits, then Undo | Blank state appears; Undo restores the prior world definition. No permanent data loss. |

### B. Painting and world manipulation

| ID | Action | Required result / evidence |
|---|---|---|
| E01 | Paint land with a click and a drag | Terrain changes after release; one gesture corresponds to one undo action. The ring indicates the selected region. |
| E02 | Paint across a face edge and near a cube corner | Geographic edit remains continuous. Record surface and shading seams separately. |
| E03 | Use a small brush while dragging quickly | Check for gaps caused by missing intermediate dabs. File a targeted issue if visible. |
| E04 | Use Raise/Lower repeatedly, then ocean paint | Elevation and wet/dry appearance change consistently with the canonical field. |
| E05 | Paint forest, grass, desert, and snow on exposed land | Correct biome overrides appear; underwater or shoreline exclusion follows current rules. |
| E06 | Test biome strength at 20%, 21%, 22%, 23%, and 85%, overlapping earlier paint | Document the current threshold behavior; validate a future fix against the chosen design contract. |
| E07 | Move sea level through both extremes; undo and redo | Shorelines, tree eligibility, and height sampling update coherently. Save/export retains the selected value. |
| E08 | Commit an edit immediately after an LOD selection; inspect recording frame-by-frame | No undesired whole-planet disappearance in the corrected implementation. Baseline behavior may expose LP-02. |
| E09 | Paint a raised silhouette near the planet limb | Picking follows visible terrain, including parts beyond the base radius; verify LP-06. |
| E10 | Reach the prototype dab limit in a generated fixture | Edit limit is clear; prior world remains usable, saveable, and undoable. No silent corruption. |

### C. Camera, movement, and detail

| ID | Action | Required result / evidence |
|---|---|---|
| C01 | Orbit by right-drag, Shift-drag, and Rotate tool; zoom by wheel and buttons | Predictable camera movement and no accidental paint during explicit rotation. |
| C02 | Alt-click a land destination and use Explore at the current point | Survey opens at the intended geographic position, currently with the implementation's preset clearance. |
| C03 | Move with WASD/arrows, adjust height with Q/E, and boost with Shift | Controls behave as documented; releasing keys or losing window focus stops continued input. |
| C04 | Move through a region in both directions and return after leaving | Major terrain and stable vegetation placement agree at the same world addresses. |
| C05 | Descend from orbit through high flight to 3–10 m over rugged terrain | Record LOD changes, hovering/intersection relative to triangles, and terrain readiness. Corrected implementation keeps safe visible clearance. |
| C06 | Traverse each cube edge, corners, the opposite side, and both poles | No unintended camera roll/heading flip, cracks, or coordinate discontinuity. Use both low and high altitude. |
| C07 | Switch Survey → God → Survey repeatedly | Mode labels, panels, pointer behavior, and location remain understandable. Document intentional altitude/heading resets. |
| C08 | Descend through the tree visibility threshold and ascend again | Record tree popping and coverage. Stable IDs remain the same when the area is revisited. |
| C09 | Inspect all six terrain faces with wireframe and normal-debug views in a temporary development build | Surface orientation and skirt faces are correct; do not globally reverse winding without evidence. |
| C10 | Change sunlight, modes, and altitude across atmosphere thresholds | Record abrupt visual changes separately from geometry or coordinate bugs. Preserve readability. |

### D. Save, restore, and recovery

| ID | Action | Required result / evidence |
|---|---|---|
| S01 | Save a named edited world; reload the same origin | Current v1 world fields restore accurately. Record that camera, sun, and undo state are not part of v1. |
| S02 | Export → retain the actual file → import into a fresh origin | Versioned terrain and biome changes are equivalent. The downloaded bytes parse and validate. |
| S03 | Import wrong radius/version, malformed JSON, malformed strokes, and an over-size file | Useful error; current in-memory world is preserved; no partial replacement. |
| S04 | Import direction vectors with norms 0.9, 0.95, 1, 1.05, and 1.1 | Document accepted values and actual brush effect; future validation fixes must enforce a clear invariant. |
| S05 | Force local-storage write failure in a disposable profile | Failure is reported and in-memory world can still be exported. |
| S06 | Put corrupt JSON in a disposable test slot and reload | Baseline silently falls back to blank; future recovery implementation must explain the failure and retain recoverable original bytes. |
| S07 | Open two tabs on the same origin and save different worlds | Record last-writer behavior; future conflict handling must be deliberate. |
| S08 | Edit, undo, redo, then export | Export contains the visible committed world; undo stack boundaries are respected. |

### E. Browser lifecycle and layout

| ID | Action | Required result / evidence |
|---|---|---|
| U01 | Focus the world-name field and sliders while in survey | Text/input controls own input; no unintended movement or world edit. |
| U02 | Cancel a pointer gesture, leave/reenter the viewport, and lose focus mid-input | No stuck paint or motion. Repeat with a mouse, touch, and trackpad where supported. |
| U03 | Resize at 1440×900, 1280×720, and a narrow portrait viewport | Controls remain reachable; the scene remains primary; overlays do not obscure essential actions. |
| U04 | Use only keyboard where practical; inspect focus indicators and labels | Missing keyboard-accessible operations are explicitly tracked; focus does not disappear into the canvas. |
| U05 | Trigger WebGL context loss in a test build/profile | Clear state and safe save/export instructions. Current code requires refresh; do not call this automatic recovery. |
| U06 | Leave the tab in the background, return, then continue input | No unexpected jump or stuck input; timing and UI resume sensibly. |

## 5. Performance measurement

The current FPS HUD uses a clamped simulation interval and can conceal long stalls. Use browser performance tooling or a separate unclamped timing probe for evidence. Do not publish an FPS claim based only on that HUD.

Use a fixed exported world and a repeatable route. Record at least:

| Scenario | What to record |
|---|---|
| Blank orbit | Startup time, steady frame time, draw calls, triangles, allocations |
| Generated orbit and repeated rotation | Visible/cached tiles, queued work, frame spikes, memory stability |
| Continuous descent to the forest | Tile/vegetation generation latency, LOD popping, GPU load |
| Low survey movement through dense forest | Frame-time distribution, tree batches, near-surface clearance |
| Paint/undo/redo after increasing stroke counts | Commit latency, maximum stall, blank-terrain interval, cache rebuild cost |
| Long repeated route | RAM/VRAM trends, cache counts, object disposal behavior, periodic stalls |
| Opposite hemisphere and pole route | Precision, orientation, lighting consistency, streaming stability |

For a first reproducible pass, a 60-second capture per principal scenario is a reasonable working protocol; use longer runs only when investigating accumulation or leakage. Select actual performance budgets after measuring named target hardware. No frame-rate or hardware minimum has been established by this bundle's source alone.

Useful diagnostic observations already exposed by the runtime:

```js
planetDebug.stats();
planetDebug.getWorld();
planetDebug.sample([0, 0, 1]);
```

`stats()` returns mode, visible tile count, cached tile count, tree count, fixed radius, and global eye coordinates. It does not provide GPU timings, queue length, collision readiness, or memory use. `getWorld()` returns a clone; modifying it does not update the running planet. `sample()` normalizes its direction and returns the canonical field, which is not a rendered-triangle intersection.

## 6. Targeted automated additions

Prioritize tests that close the known risks:

1. **Rendered geometry orientation and seam tests:** all six face mappings, all shared edges/corners, mixed LOD edge topology, normal continuity, and skirt orientation. Separate exact position equality from visual continuity.
2. **Picking regression:** a ray that intersects elevated terrain but misses the base sphere must still select that terrain once LP-06 is fixed.
3. **Biome threshold regression:** weak paint must follow the chosen categorical/blended contract and must not unexpectedly erase a valid earlier override.
4. **Import semantics:** require normalized brush directions; exercise every boundary condition, unsupported version, and file-size route.
5. **Save recovery integration:** invalid stored JSON, failed writes, backup restoration, and future format migration. Use isolated browser state.
6. **World identity across scheduling:** once workers exist, vary job completion order and reject stale revisions without changing canonical geography or tree IDs.
7. **Terrain readiness integration:** edits and mode changes retain safe visible geometry while replacement data is pending.

Do not add a broad new test framework solely to test constants already covered. Choose the smallest tooling that exercises the actual failure path. Browser screenshots are necessary for canvas/WebGL regressions, but a screenshot alone does not validate save recovery, determinism, or interaction.

## 7. Acceptance gates for the next milestones

### Gate A — Reproducible current prototype

- Exact source and dependency version recorded.
- Existing nine tests and syntax checks pass.
- A real browser renders the source project and performs creation, exploration, save, export, and import.
- Representative screenshots and console findings are retained.
- Known limitations are reported without relabeling unimplemented features as finished.

### Gate B — Stable terrain foundation

- Paint commits retain a coherent visible surface.
- Close traversal maintains the defined clearance/collision contract.
- Face boundaries, poles, and differing LODs are traversable without demonstrated blocking defects.
- Real frame timings and memory trends are bounded for named target hardware.
- Repeated travel, editing, and reload preserve the same geography and object identity.

### Gate C — Safe creature expansion

- A bird avatar uses the same geographic location and terrain as God mode.
- Landing waits for a valid destination and relevant collision data.
- A walking animal is grounded by a tested collision solution, including slopes and terrain edits.
- Returning to God mode and saving/reloading preserves the documented state.
- Added animation and physics do not silently change the procedural world or break existing v1 save import.

## 8. Suggested result template

```text
Test ID:
Source/manifest revision:
Browser/OS/hardware:
Viewport/DPR:
Fixture/seed/stroke count:
Steps performed:
Expected behavior:
Observed behavior:
Result: PASS / FAIL / BLOCKED / NOT RUN
Evidence files:
Known limitations:
Follow-up issue:
```

Always distinguish a blocked test from a failed game behavior, and a passing unit test from a passing visual experience. Preserve the approved prototype while closing concrete gaps.



---

*Source document: docs/11-DEVELOPMENT-ROADMAP.md*

# 11 — Continuation roadmap and definition of done

The next agent should preserve the approved prototype and work toward the complete creation/exploration journey. This roadmap specifies dependencies and evidence, not a delivery schedule. The intended result is a downloadable PC game built on Three.js with a 100 km-radius planet.

## Phase A — Establish and protect the baseline

**Work:** Install the bundled dependency, run the existing tests, launch the canonical project, export any user world, and capture the first complete manual baseline. Record hardware, browser, viewport, console output, real frame times, and representative views. Verify the original and offline combined HTML separately if they are being delivered.

**Scope:** Source project and its existing controls; no engine migration or broad visual redesign.

**Done when:** Another developer can reproduce startup, generate, paint, orbit, survey, undo/redo, save/reload, and export/import from the written steps. Failures are recorded with concrete reproduction and source symbols. The performance record uses unclamped elapsed time, not the current HUD FPS value.

## Phase B — Make world editing and descent dependable

**Work:** Address the highest-priority verified defects in the issue register. Retain a valid surface during edit rebuilds, define terrain/camera clearance against available triangles, improve silhouette picking, reconcile biome override thresholds, and make save failures visible. Use targeted regressions for each behavior changed.

Then improve expensive paths: spatially restrict stroke evaluation, invalidate affected tiles rather than all caches, maintain stable coarse fallbacks, and add measured work budgets. Move pure geometry sampling into workers when profiling justifies it, with revision IDs and cancellation rather than an unbounded worker queue.

**Done when:** Repeated paint/undo and fast descent do not expose whole-world gaps; navigation and picking agree with visible terrain at the supported detail level; saves remain compatible or follow a documented migration; sustained travel does not accumulate unbounded memory or pending work. Record unresolved limits rather than calling the scene fully seamless on appearance alone.

## Phase C — Embodied bird exploration

**Work:** Add one clearly visible bird with third-person chase camera, flap/glide/bank states, accessible controls, and takeoff/landing. Use the current world coordinates and stable terrain definition. Keep the survey camera as a diagnostic mode if useful.

Create or obtain an appropriately licensed model and animations, record asset source and scale, and optimize it for the web runtime. A self-contained procedural prototype avatar may prove controls, but the user-facing milestone should have readable embodiment and movement.

**Done when:** The player can choose a location from God view, fly through its actual landscape, approach a valid landing area, and return to God view with an understandable location. Flight cannot outrun collision/terrain readiness unsafely. Models and animations do not change the world definition or save identity.

## Phase D — Walking animal and grounded interaction

**Work:** Add one quadruped, local physics/collision integration, grounded locomotion, slopes, obstacle response, and safe bird/animal transitions. Choose the physics implementation deliberately and document units, local frames, collider lifetime, origin adjustments, and fixed-step timing.

**Done when:** The player can walk beneath trees and over the same terrain seen from above, cross patch and cube-face boundaries, and switch forms near coasts and cliffs without burial, unsupported falling, or unexplained distant relocation. Ground collision and terrain edits update coherently.

## Phase E — Persistence and world management

Some save reliability work belongs in Phase B; this phase expands the product surface.

**Work:** Add named slots, autosave with failure reporting, recoverable snapshots, bookmarks, player/form position, world time, and a generator-compatibility strategy. Retain portable imports and exports. Distinguish renderer cache files from durable authored data.

**Done when:** A user can create two worlds, reopen either intentionally, recover a prior complete save after interruption, and resume near a saved landmark. Opening a v1 world either reproduces its expected geography or clearly enters a tested migration. A new generator never silently replaces existing work.

## Phase F — Richer environments

**Work:** Add biome variety, geographic composition, distant forest representation, audio, and coherent regional features. Design a drainage/basin system before relying on procedural rivers; define localized terrain representation before extensive caves. Keep weather presentation separate from consequential erosion or ecology unless the latter is explicitly implemented.

**Done when:** New content makes exploration more distinctive while respecting established generation, traversal, save, and performance contracts. Geographic connections remain coherent at tile boundaries and after edits.

## Phase G — Desktop delivery

**Work:** Select and implement a desktop wrapper/build process after the browser baseline is stable. Define supported OS targets, save location, export/import behavior, update strategy, packaging dependencies, and installer testing. Preserve the ability to debug the Three.js runtime independently.

**Done when:** A clean target computer can install or open the produced desktop artifact, launch the game without a development environment, save and reopen worlds, and recover/export them. Merely wrapping a page or providing a source ZIP is not proof of a finished desktop release.

## First full gameplay acceptance journey

1. Start from an ocean canvas on the 100 km-radius world.
2. Paint a distinctive island and raise a recognizable ridge.
3. Establish a forest and mark a destination from orbit.
4. Descend as a bird to that same destination.
5. Land and walk through the corresponding forest.
6. Return to God mode and alter a small feature.
7. Save, close the game, reopen it, and revisit the same altered place.

The evidence should include the saved fixture, geographic landmarks or stable IDs, before/after captures, console state, and measured performance conditions. Passing this journey is more meaningful than adding many unrelated god powers.

## Per-change handoff record

For each milestone or substantial change, record the user-visible result, relevant source files/symbols, compatibility impact, test commands and outputs, browser evidence, performance conditions, and remaining issues. Update the scope matrix so planned work cannot be mistaken for completed work. Keep the next action concrete enough for another agent to resume without reverse-engineering the chat.



---

*Source document: docs/12-EXTENSION-CONTRACTS.md*

# 12 — Engineering contracts for future extensions

These are proposed constraints for continuation, derived from the user's requirements and the current architecture. They are not claims that the baseline already implements every mechanism.

## 1. Canonical geography

Keep planet coordinates and the world definition independent of rendering. Every camera mode, terrain mesh, collider, distant map, and vegetation system should refer to the same geographic location. The current `field(world, direction)` is the seam around which to organize this work.

Use meters for canonical data. Document any rendering or physics conversion at one boundary. Keep the fixed 100000 m base radius unless the user changes that choice. Distinguish base radius, terrain elevation, water surface, and clearance above the local surface.

A pure heightfield gives one surface height for each outward direction. Caves and overhangs need separate data or a hybrid representation; a denser global heightfield does not add that topology.

## 2. Deterministic generation and compatibility

Tree and terrain identities must not depend on visit order, render patch splitting, worker completion order, or an unrelated random draw. The current stable tree key and seeded field provide useful invariants to retain.

Changes to noise, frequency bands, brush interpretation, biome thresholds, cell density, or asset ordering can alter a saved planet even if its JSON shape stays valid. Separate generator compatibility from save-container syntax. Keep the old generator available, explicitly migrate, or bake required authoritative fields; do not silently reinterpret all v1 worlds.

Store normalized directional data under a chosen future contract. The existing importer accepts near-unit vectors without normalizing them, so normalizing old input is a behavior change that needs a compatibility decision.

## 3. Rendering and LOD

Keep persistent cells separate from view-dependent meshes. A render patch may split or disappear without losing world edits or tree identity. Coarse parents should remain valid until child replacements are ready. Stitching, normals, surface shading, and collider agreement each need their own validation; a skirt only hides some visual gaps.

Use measured screen error and bounded resource queues when refining. The current constants are soft heuristics. Future quality presets should control meaningful working sets and budgets rather than changing the seed or fundamental geography.

## 4. Worker jobs

Worker messages should carry a world identity, world/generator revision, region address, requested detail level, and operation ID. Outputs must identify the input revision. A job that finished after a newer edit must be discarded or recomputed rather than applied over the player's changes.

Keep worker payloads serializable and transfer buffers deliberately. Bound in-flight jobs and memory. Prefer useful coarse detail and cancel work behind a rapid camera move. Main-thread integration still costs time; measure upload/mesh creation as well as sampling.

## 5. Editing transactions

Maintain user gestures as transactions. A drag may contain many dabs, but Undo should reverse the intended action. Preview state should not become durable data until committed. Regeneration should respect authored layers and invalidate affected derived data in a controlled order.

If an edit changes sea level or drainage, the impact may exceed the brush's local patch. Track broader summaries and region dependencies explicitly. Do not discard a user's manual exception merely because a new tree patch was generated.

## 6. Traversal and physics

Define radial up/gravity and tangent frames explicitly. Carry orientation smoothly across the sphere and test both poles. A body above a mathematical height sample is not automatically above a coarse visible triangle or obstacle.

Separate simulation time from rendering time and performance measurement. If using fixed-step physics, cap catch-up work and interpolate presentation. Document how local origins affect bodies, velocities, ray queries, colliders, particles, and camera tracking.

At transitions, define a valid arrival point and require the necessary terrain/collision to be ready. A short preparation transition is preferable to an unsupported landing. Preserve location and heading in a way the player can understand.

## 7. Save transactions

Save serializable authoritative state, not Three.js objects. Treat generated meshes and reproducible caches as disposable. Persist edits, object exceptions, and any simulation outcomes that cannot be reconstructed.

A save operation must have a clear success/failure boundary. Keep a previous complete copy and avoid overwriting unreadable data during a silent fallback. For multiple slots/tabs or desktop updates, define conflict and migration behavior. Keep export/import portable and validate at the boundary.

Player position, mode, bookmarks, sun/time, and undo history require deliberate decisions; they are not currently persisted by v1. Document which are durable, which are session preferences, and which are disposable.

## 8. Simulation scope

The user's request establishes an explorable persistent world, not continuous full-fidelity simulation of every tree and creature. If ecology is added, active nearby behavior and coarse distant region state need explicit synchronization and saved timestamps. Time acceleration magnifies those consistency requirements.

## 9. UI and input ownership

Keep creator tools accessible in God view and exploration unobstructed. Menus, text fields, pointer capture, camera dragging, and character movement must have clear ownership. Remapping controls, reduced-motion options, and touch support should not create accidental paint or stuck movement.

The renderer is not the owner of game rules. Avoid coupling scene disposal to deleting saveable entities. Keep diagnostics available without making implementation details part of normal player UI.

## 10. Evidence before release claims

CPU tests establish mathematical and serialization invariants. Browser tests establish module loading, graphics behavior, DOM input, file operations, and visible gameplay. Benchmarks establish performance only for recorded hardware/settings/scenarios. Desktop package tests establish installation and platform behavior. Keep those evidence categories separate in every release report.



---

*Source document: examples/README.md*

# Example worlds

These are newly authored, non-personal fixtures for the receiving agent. They are not recovered player saves. All use save version 1 and the fixed 100000 m radius.

| File | Purpose | Seed | Dabs |
|---|---|---:|---:|
| `blank-ocean.planet.json` | Minimal starting ocean canvas | 13428 | 0 |
| `generated-world.planet.json` | Repeatable seeded terrain for comparison | 17 | 0 |
| `painted-island.planet.json` | Authored land, raised terrain, forest, and a small grass clearing | 44 | 5 |

Import a fixture using the game's Import button. Export or otherwise preserve an existing user world first; the import changes the active in-memory world and saving afterward uses the single local slot.

The painted fixture is centered near 14.3239° N, 26.9290° E, close to the prototype's default orbital direction. At its main land/raise center, the current CPU field returns roughly 1073.385 m of terrain elevation and forest biome. These are deterministic data checks, not a claim about a screenshot or terrain collision.

Run `node tools/check-examples.mjs` from the handoff root to validate all fixtures using the actual runtime importer, JSON round-trip, and sampled terrain/tree checks. The schema at `schemas/planet-v1.schema.json` is a structural companion and cannot express the importer’s direction-vector norm check.



---

*Source document: verification/VERIFICATION-REPORT.md*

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

*Source document: THIRD-PARTY-NOTICES.md*

# Dependency and asset provenance

## Three.js

- Package: `three`
- Pinned version: `0.160.1`
- Distribution: official npm tarball obtained using `npm pack three@0.160.1 --ignore-scripts`
- Included archive: `vendor/three-0.160.1.tgz`
- License text: `vendor/THREE-LICENSE.txt`
- Version, size, SHA-256, npm shasum, and integrity metadata: `vendor/DEPENDENCY-METADATA.json`

The archive is preserved intact. It includes the upstream package's own source, examples, and notices, including notices for bundled example assets. The game uses the core renderer module and procedural geometry; it does not use the example fonts or models. Preserve applicable notices if you later adopt those assets. The offline HTML embeds the core module from this exact distribution.

## Project content

The prototype source was generated in the conversation for this project. No public distribution license was selected for the game's own code in the supplied materials. The handoff does not silently assign one. Decide project licensing before a public release if needed.

The world terrain, conifer geometry, star positions, and atmospheric shader are procedural code. No externally downloaded bird/fox mesh, texture pack, sound library, or licensed character asset is bundled, because those systems have not been added.

`references/Original-Planet-Visual.png` is the image the user supplied as visual direction. Its inclusion preserves the user's reference for continuation; the package makes no claim about the image's original author or commercial redistribution rights. The original plan's public documentation links are historical references, not bundled engine code.

## Sources for implementation status

The actual project files and verification records support this handoff's implementation claims. Product goals are drawn from the current game conversation. No unrelated personal or business data, credentials, chat exports, or connected-account material is included.



---

*Source document: VERSION-NOTES.md*

# Version notes

## Game v0.1.0 — preserved baseline

The game files under `project/` are exact copies of the supplied `Living_Planet_Source_v0.1.zip` members. The original combined HTML is preserved at `prototype/Living_Planet_v0.1.html`. Source comparison and hashes are recorded under `verification/` and in the package manifest.

## Handoff edition 1 — December 5, 2026

Added a start-here guide, next-agent brief, project instructions, extensive product and engineering documentation, save schema, example worlds, source/variant provenance, verification utilities, packaging utilities, and the pinned official Three.js 0.160.1 npm distribution and license. A separate offline single-file export embeds the same pinned renderer dependency without changing gameplay code.

This edition changes packaging and documentation, not the game source version. It does not add bird/animal gameplay, physics, autosave, workers, or desktop installation. Historical planning documents remain available and are clearly marked as superseded where stack or radius differs.

See `verification/VERIFICATION-REPORT.md` for checks actually performed during handoff assembly. Future releases should add entries describing source changes, generator/save compatibility, and testing evidence.

