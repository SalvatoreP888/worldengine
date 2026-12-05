# Architecture — exact v0.1 implementation

This document describes the source preserved in `project/`, not the broader game envisioned in the historical planning document. The supported design baseline is **Three.js 0.160.1, a 100,000 meter radius, a creator view, a survey camera, and a versioned procedural world**. The code is ordinary browser JavaScript ES modules. It is not TypeScript, Vite, Unreal, Electron, WebGPU, or a finished animal game.

All implementation statements below refer to the included source. Proposed changes are explicitly identified as future work.

## Source map

| File | Responsibility | Useful entry points |
|---|---|---|
| [project/package.json](../project/package.json) | Project metadata, the pinned dependency, Node launch/test commands | `dependencies.three`, `scripts.start`, `scripts.test` |
| [project/index.html](../project/index.html) | DOM interface, local Three.js import map, startup error surface | `#viewport`, `#panel`, `#loading`, dynamic import of `game.mjs` |
| [project/src/world.mjs](../project/src/world.mjs) | Renderer-independent procedural definition, sphere coordinates, brush records, validation, tree placement | `newWorld`, `compileWorld`, `field`, `treeAt`, `validateWorld` |
| [project/src/game.mjs](../project/src/game.mjs) | Scene, terrain meshes, detail selection, trees, cameras, input, local saves, UI wiring | `meshFor`, `selectTiles`, `updateCamera`, `replaceWorld`, `tick` |
| [project/src/style.css](../project/src/style.css) | Compact creator interface, responsive layout, visibility and feedback styles | `.panel`, `.status`, `.move-pad`, `.hide` |
| [project/server.mjs](../project/server.mjs) | Small static HTTP server for local development | HTTP request handler and `PORT` |
| [project/tests/world.test.mjs](../project/tests/world.test.mjs) | Node tests of the pure world model | Nine `node:test` cases |
| [prototype/Living_Planet_v0.1.html](../prototype/Living_Planet_v0.1.html) | Convenience single-file distribution with inline app code and remote Three.js imports | Dynamic CDN import and fallback |

The project sources are the maintainable implementation. The standalone HTML is a distribution snapshot; changes to it do not automatically update the project and vice versa.

## Runtime boundaries

### Authoritative world

The mutable `world` record holds the world name, version, fixed radius, seed, generated/blank flag, sea level, and ordered paint dabs. It has no Three.js objects, meshes, GPU buffers, DOM nodes, or class instances. `newWorld()` constructs this serializable record.

`compiled` is a derived copy created by `compileWorld(world)`. It precomputes each dab's spherical cutoff, `edge = cos(r / RADIUS)`. The renderer and tree sampler read this copy. Save/export writes `world`, which does not contain those cached cutoff values.

`field(compiled, direction)` is the authoritative terrain/biome query. The direction is intended to be a unit vector from the planet center. Its result includes underlying terrain height `h`, the height `surface` used by rendering and the survey camera, biome, temperature approximation, moisture approximation, and fine roughness. See [World generation](04-WORLD-GENERATION.md) for exact equations.

**Source:** [world.mjs](../project/src/world.mjs), `newWorld`, `compileWorld`, `field`; [game.mjs](../project/src/game.mjs), `world`, `compiled`.

### Disposable rendering

Terrain `BufferGeometry`, vertex colors, computed normals, instanced tree transforms, selection queues, and the mesh cache are derived presentation data. Rebuilding these does not itself alter the saved world. The authoritative world can be evaluated without installing Three.js, which is why the Node tests can run independently of WebGL.

The initial separation is useful but incomplete: scene management, input, persistence, UI, and cameras all live in a single `game.mjs` module. Their responsibilities are functionally separated inside that file rather than enforced through separate modules.

### Transient application state

The following values are not persisted by v0.1:

- Orbit and survey camera position, orientation, altitude, current mode, or movement keys.
- Sun angle, brush radius, selected tool, brush strength, panel visibility, or renderer settings.
- Undo/redo stacks, uncommitted gestures, mesh/tree caches, animation frame counters, or performance display values.
- Bird/animal entities, object-removal exceptions, ecological time, and bookmarks; those systems do not exist yet.

**Source:** [game.mjs](../project/src/game.mjs), module-level state, `save`, `exportWorld`, `setMode`.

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

**Source:** [world.mjs](../project/src/world.mjs), `RADIUS`, `faceDirection`; [game.mjs](../project/src/game.mjs), `tileDesc`, `meshFor`, `updateCamera`, `tick`.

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

**Source:** [index.html](../project/index.html), module script; [game.mjs](../project/src/game.mjs), top-level initialization and end-of-module startup calls.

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

**Source:** [game.mjs](../project/src/game.mjs), `tick`, `processTiles`, `updateTrees`.

## Editing transaction flow

An input gesture accumulates `makeStroke()` dab records in `gesture.dabs`. `world` and `compiled` remain unchanged while dragging. The ring previews the brush footprint; it does not preview the resulting heightfield.

On pointer release, `endGesture()` appends all dabs from that gesture and calls `replaceWorld()` once. The previous full world is cloned into undo history, redo is cleared, and the new world is compiled. All terrain meshes and tree caches are discarded and six root tiles are rebuilt. The interface marks the world unsaved.

One gesture is therefore one undo action but may contain many saved dabs. `world.strokes.length` counts dabs, not complete mouse gestures. Up to 35 prior full-world snapshots are retained in the ordinary edit path, and up to 1,600 dabs are accepted in a world.

`Generate`, `Blank ocean`, importing a file, and committing a sea-level slider change also replace the world through this path. Changing the name mutates `world.name` directly, marks it unsaved, and does not create an undo snapshot. Sun and brush settings are transient UI changes.

**Source:** [game.mjs](../project/src/game.mjs), `addDab`, `endGesture`, `replaceWorld`, `undoWorld`, `redoWorld`, UI event handlers.

## Persistence boundary

`save()` writes exactly the current serializable world to one local-storage key. `exportWorld()` writes the same record as a readable JSON download, named from the sanitized world name plus `.planet.json`. Import performs a file-size check, JSON parsing, and `validateWorld()` before replacing the current world.

There is no automatic periodic save, named multi-slot database, transactional file-write layer, backup rotation, or separate generator-version field. The top-level version is `1`; changing noise or placement formulas while retaining that version may change old worlds. See [Saves and file formats](06-SAVES-AND-FILE-FORMATS.md) for the exact compatibility contract and outstanding persistence work.

**Source:** [world.mjs](../project/src/world.mjs), `validateWorld`; [game.mjs](../project/src/game.mjs), `storageKey`, `save`, `exportWorld`, import handler.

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

**Source:** [game.mjs](../project/src/game.mjs), `window.planetDebug`.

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
