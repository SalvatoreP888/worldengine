# Architecture — Living Planet v0.5.0 (world generation v2 + bird flight)

This document describes the canonical source in `project/`. The stack is **Three.js 0.160.1, a fixed 100,000 m radius planet, vanilla JavaScript ES modules, and module Web Workers**. It is not TypeScript, Vite, React, Unreal, Electron, WebGPU, or a finished animal game. All implementation statements refer to the code under `project/src/`; proposed changes are explicitly marked as future work.

## Source map

| File | Responsibility | Useful entry points |
|---|---|---|
| `project/package.json` | Version `0.5.0`, pinned `three@0.160.1`, `start`/`test` scripts | `scripts.start`, `scripts.test` |
| `project/server.mjs` | Loopback static HTTP dev server | `PORT` |
| `project/index.html` | DOM: viewport, top actions, creator panel (brushes, seed/land/style controls, sea/sun, undo/redo), HUD, flight HUD/stall banner/help, move pad, bird touch pad, loading overlay, import map, inline SVG icon/logo sprite (24 symbols) | `#seed`, `#random-seed`, `#land`, `#style`, `#generate`, `#blank`, `#loading`, `#bird`, `#flight-hud`, `#stall-banner`, `#bird-pad` |
| `project/src/core.mjs` | Constants (`RADIUS=100000`, `VERSION=2`, `GENERATOR=2`), clamp/mix/smooth/unit/dot, `hash`/`noise`/`fbm`, cube-face addressing (`faceDirection`, `faceUV`, `faceIndex`, `tileBounds`), `normalizeDirection`, base64, `slerpDirection` | pure math/shared helpers |
| `project/src/v1.mjs` | Locked legacy generator 1 evaluator: original field, colour, trees, compile | `field`, `terrainColor`, `treeAt`, `compileWorld` |
| `project/src/grid.mjs` | Generator-2 grid topology (neighbours, duplicate sync), raw recipe, land calibration, thermal erosion, priority-flood + flow accumulation + stream-power carving, lakes/rivers, `u16q` encode/decode, bilinear `sampleGrid` | `generateGrid`, `encodeGrid`, `decodeGrid`, `sampleGrid`, `buildNeighbors` |
| `project/src/gen2.mjs` | Generator-2 evaluation: grid + detail + water damping, spatial stroke index, strokes, climate/rain shadow, continuous `landWeights`, biome classification, `terrainColorV2`, `treeDensity`, `treeAtV2`, `classifyTreeKind`, `cellScatterV2` | `fieldV2`, `terrainColorV2`, `treeAtV2`, `buildStrokeIndex`, `treeDensity` |
| `project/src/world.mjs` | Public world facade: constants, `newWorld`, `generateWorld`, `makeStroke`, `compileWorld`, dispatching `field`/`terrainColor`/`treeAt`/`scatterAt`, `validateWorld`, grid validation | renderer-independent API |
| `project/src/terrain-core.mjs` | Pure tile geometry data (`TILE_N = 32`: 33×33 samples + 128 skirt vertices = 1217 vertices, 6912 indices): `tileDesc`/`rootTiles`, `buildTileData` (positions, colours, indices, analytic normals, gen2 colour attributes), `buildTreePatchData` (trees + rocks + bushes), `createTileBounds`, `tilesIntersectCaps` | shared by worker, fallback, tests |
| `project/src/terrain-material.mjs` | Materials: legacy vertex-colour `MeshStandardMaterial` and generator-2 per-fragment colour shader material (`createGen2Material(sea)`) | shader injection through `onBeforeCompile` |
| `project/src/terrain.worker.mjs` | Module worker: `world`/`build`/`trees` messages, compiles world per revision, transfers tile buffers and tree lists | `handleWorld`, `handleBuild`, `handleTrees` |
| `project/src/terrain.mjs` | `TerrainManager`: quadtree selection, worker pool, revision-tagged pending→active swap, dirty-cap geometry reuse, material choice per revision, off-thread tree requests, main-thread fallback, stats | `setWorld`, `update`, `requestTreePatch`, `visibleMeshes`, `stats`, `dispose` |
| `project/src/tree-assets.mjs` | Procedural low-poly vegetation and ground-prop asset library: fir (flared trunk + seven drooping jagged bough whorls), pine (curved stem + flat umbrella pads), broadleaf (forked trunk + clustered canopy lobes), bush and boulder geometries; all merged vertex-coloured non-indexed meshes sharing one flat-shaded `MeshStandardMaterial` | `getTreeAssets`, `buildFirGeometry`, `buildPineGeometry`, `buildBroadleafGeometry`, `buildBushGeometry`, `buildRockGeometry` |
| `project/src/bird-flight.mjs` | Pure deterministic Planet-centred bird-flight physics (no Three.js/DOM/storage): 3.6 kg / 2.1 m wingspan / 0.62 m² raptor, gravity, `½ρV²SCL(α)` lift with stall branch, induced/parasitic/stall drag, flap thrust, tuck/brake, stability-augmented lift trim, air density vs altitude, surface callback contact, telemetry | `BIRD_LIMITS`, `airDensity`, `aeroCoefficients`, `createBirdFlight`, `BirdFlight` (`step`, `telemetry`, `reset`) |
| `project/src/bird-assets.mjs` | Procedural Three.js raptor asset library and articulated rig: lofted body/head, hooked beak, glossy eyes, tucked talons, fanned banded tail, layered wing coverts/secondaries/primaries; cached vertex-coloured feather/keratin/eye materials; 1,980 triangles | `getBirdAssets`, `createBird`, `buildBird*Geometry` |
| `project/src/game.mjs` | Three.js scene, lighting (sun + cool fill), hero atmosphere/star field, God/Explore/Bird modes and chase camera, bird simulation glue/HUD/crash relaunch/touch pad, input/editing, generator controls, per-species tree + prop instancing, saves/import/export, UI wiring, loading overlay, `window.planetDebug` | `replaceWorld`, `generateFromSeed`, `updateTrees`, `setMode`, `enterBirdMode`, `updateBirdSimulation`, `updateBirdCamera`, `updateFlightHud`, `tick` |
| `project/src/style.css` | Compact creator UI, generator control styles, flight HUD/stall banner/help/touch-pad styles, responsive rules | `.panel`, `.status`, `.seed-row`, `.field-row`, `.hide`, `.flight-hud`, `.stall-banner`, `.bird-pad` |
| `project/tests/` | Node tests (8 files, 73 tests): `world`, `gen2`, `grid`, `terrain`, `tree-assets`, `bird-flight`, `bird-assets`, `v1-golden` (+ `v1-golden.json`) | see doc 10 |
| `prototype/Living_Planet_v0.1.html` | Preserved original single-file distribution (v0.1 code, CDN Three.js) | historical |

The `project/` sources are the maintainable implementation. Standalone HTML files are distribution snapshots produced by `tools/build-standalone.mjs`; edits there do not update the source and vice versa.

## Data flow overview

```text
world record (canonical v2 JSON, serializable)
   │  newWorld / generateWorld / validateWorld
   ▼
compileWorld(world) ─── generator 1 ──▶ v1.compileWorld (strokes + edge)
   │                                    v1.field / v1.terrainColor / v1.treeAt
   └── generator 2 ──▶ strokes + edge, decoded grid (_grid, WeakMap-cached per encoded object),
                       spatial stroke buckets (_strokeBuckets)
                       gen2.fieldV2 / terrainColorV2 / treeAtV2 / treeDensity
   │
   ├── TerrainManager.setWorld(compiled, { dirtyCaps })
   │      serializableWorld(compiled) (drops _keys, strips edge) ──▶ workers
   │      worker compiles its own copy; buildTileData(compiled, tile)
   │      tile payload {positions, colors, indices, normals, gen2 attributes?}
   │      ◀── transferred buffers; main thread creates BufferGeometry
   │      pending revision → atomic swap → active meshes
   │
   ├── tree requests: TerrainManager.requestTreePatch(tile) ──▶ workers buildTreePatchData
   │      ◀── { trees, rocks, bushes } lists → game.mjs InstancedMesh groups
   │
   ├── bird mode: bird-flight.step(dt, input, { surface: dir => field(compiled, dir).surface, seaLevel: world.sea })
   │      planet-centred Float64 p/v → telemetry orientation/AGL/stall → bird-assets rig + chase camera
   │      render at p − origin; trees/terrain continue streaming around the chase eye (mode passed as 'survey')
   │
   └── picking/sampling/HUD use compiled via field(...); planetDebug exposes state
```

### Authoritative world

`world` is the mutable canonical v2 record: `version`, `generator`, `radius`, `name`, `seed`, `generated`, `sea`, `settings`, `grid`, `strokes`. It holds no Three.js objects, GPU buffers, DOM nodes, or functions. For generator 2 generated worlds, `grid` is the baked, quantised elevation/water grid (`u16q` base64) that pins the coarse geography in the save.

`compiled` is a derived copy produced by `compileWorld(world)`. It never mutates the input. For generator 2 it contains the decoded grid `_grid` (decoded once per encoded grid object via a `WeakMap`, so stroke edits that keep the same grid object share it), each stroke's `edge = cos(r/RADIUS)`, and the spatial stroke index `_strokeBuckets`. For generator 1 it contains the legacy compiled copy with per-stroke `edge`. Save/export writes `world`, never `compiled`.

`field(compiled, d)` is the authoritative terrain query, dispatching on `generator`:

- Generator 1 returns `{ h, surface, biome, temperature, moisture, rough }` with four land biomes plus shore/ocean.
- Generator 2 returns `{ h, surface, biome, temperature, moisture, rough, water }` with six continuous-weight land biomes plus shore/ocean/lake and inland water.

**Source:** `world.mjs` (`newWorld`, `generateWorld`, `compileWorld`, `field`, `terrainColor`, `treeAt`, `validateWorld`); `gen2.mjs`; `v1.mjs`; `grid.mjs`.

### Disposable rendering and workers

`BufferGeometry` attributes (positions, colors, indices, normals, generator-2 colour/relief inputs `aH/aWater/aTemp/aMoist/aDensity/aDetail/aSlope`), materials, meshes, worker pools, pending/active revision state, tree instances, selection queues, and caches are derived presentation data. Rebuilding them does not alter the saved world. The pure world/grid/tile modules import no Three.js or DOM code, so Node tests run without a GPU.

### Transient application state (not persisted)

- Orbit/survey camera position, orientation, altitude, current mode, held keys.
- Bird mode state: `birdFlight` planet-centred position/velocity/bank/controls, `birdTelemetry`, chase camera offsets/distance, mouse steering, crash countdown, last bird HUD values (ephemeral; never saved).
- Sun angle, brush tool/radius/strength, Rotate toggle, panel visibility, renderer settings.
- Seed/Land/Style control values before Generate/Blank ocean writes them into a world.
- Undo/redo stacks (in-memory snapshots; up to 35), uncommitted gestures.
- Terrain/tree caches, worker jobs, pending revisions, frame counters, HUD values.
- Walking-animal entities, landing/perching, object-removal exceptions, weather/thermals, ecology, bookmarks (do not exist yet).

**Source:** `game.mjs` module state, `save`, `exportWorld`, `setMode`, `syncUI`.

## Coordinate contract (unchanged 100 km radius)

| Quantity | Representation | Meaning |
|---|---|---|
| Base radius | `RADIUS = 100000` | Metres from planet centre to base sphere |
| Sea level | `world.sea` | Metre offset from base radius |
| Terrain height `h` | `field(...).h` | Metre offset, clamped `[-4200, 6200]` |
| Water level `water` | Generator 2 `field(...).water` | Column water surface: sea level, or lake/river level where inland water exists |
| Visible surface `surface` | `field(...).surface` | `max(h, water)` (`max(h, sea)` for generator 1) |
| Geographic direction | `[x, y, z]` or normalized `Vector3` | Unit vector from planet centre |
| Canonical position | `direction × (RADIUS + height)` | Planet-centred metres |
| Grid vertices | `face·S² + j·S + i`, `S = n+1`, `u = −1 + 2i/n`, `v = −1 + 2j/n` | Generator 2 cube-sphere grid addressing |
| Stroke / tree grids | Angles in radians; `TREE_GRID = 16384` per face | See docs 04 |
| Tile centre | `tile.center = d × RADIUS` | Base-sphere tile centre |
| Tile local vertex | `d × (RADIUS + surface) − tile.center` | Local `Float32` coordinates |
| Render origin | `origin = worldEye` | Global camera position updated each frame |
| Rendered mesh position | `tile.center − origin` | Camera-relative placement |
| Three.js camera position | `(0, 0, 0)` | Scene is positioned around the camera |

Planet maths runs in JS doubles; vertex buffers are float32. Positive Y is north; latitude `asin(y)`, longitude `atan2(x, z)`; zero longitude toward +Z, positive toward +X. The six cube faces use the fixed table in doc 04. Camera-relative placement is a float32 precision strategy, not proof that every future effect/physics system is precision-safe.

## Startup sequence

1. `index.html` builds the DOM (including new `#seed`, `#random-seed`, `#land`, `#style` controls) and imports `src/game.mjs` via the import map (`three` → local `node_modules/three/build/three.module.js`). Import failures are written into `#loading-msg`/`#loading-error`.
2. `readStoredWorld()` reads `living-planet-world-v2`; if absent, reads legacy `living-planet-world-v1`; parses and validates through `validateWorld` (v1 input becomes canonical v2 generator 1). On failure it copies raw text to `<key>-backup` and returns a fresh v2 blank world (`newWorld()`) plus a boot toast.
3. `compileWorld(world)` builds derived data and undo/redo stacks start empty.
4. Scene, renderer, lights, atmosphere, stars, cursor, `planet`/`vegetation` groups, `getBirdAssets`/`createBird()` rig (hidden), pure `createBirdFlight()` state, and `new TerrainManager({ group: planet })` are created. Workers are module workers from `terrain.worker.mjs` (or injected `createWorker`); default count is `clamp(hardwareConcurrency − 1, 1, 4)`, max 16. If `globalThis.__LP_WORKER_SOURCE__` is a non-empty string (standalone HTML builder), a Blob URL module worker is created from that embedded source; otherwise the relative module URL is used.
5. Event handlers are wired; `resize()`, `syncUI()`, `updateCamera(0)` establish initial state.
6. `terrain.setWorld(compiled, { dirtyCaps: null })` starts a full revision (revision 1) with the legacy or gen2 material chosen from the world.
7. `tick` starts via `requestAnimationFrame`; the loading overlay hides when `terrain.stats.visible > 0` (or after 8 s) and then shows any boot toast.

**Source:** `index.html`; `game.mjs` top-level startup, `readStoredWorld`, `tick`; `terrain.mjs` constructor/`setWorld`.

## Update loop (`tick(now)`)

1. Schedule next animation frame.
2. Compute `rawDt = max(0.0001, (now − prev)/1000)`; simulation `dt = clamp(rawDt, 0.001, 0.05)`.
3. Update displayed FPS from `frameMs = 0.8·frameMs + 0.2·min(rawDt, 2)·1000` (unclamped frame interval up to a 2 s cap; LP-07 fix).
4. In Bird mode, `updateBirdSimulation(dt, now)` first: step physics with keyboard/drag input and `{ surface: birdSurface, seaLevel: world.sea }`; on contact freeze for 1.35 s, toast splash/crash/touchdown and relaunch in a safe glide. Then `updateCamera(dt)`: advance orbit/survey camera, or for Bird smooth chase-camera offsets relative to the bird, clamp above sampled terrain, set speed FOV + bank roll, pose the procedural raptor at `birdPosition − origin`, and compute `origin = worldEye`; atmosphere/stars/tree groups follow.
5. `terrain.update(worldEye, modeForTerrain, origin, now)` — `modeForTerrain` is `'survey'` for both Explore and Bird (local-height correction/fast selection) and `'orbit'` for God view; update eye/origin/mode; mark selection dirty on camera change; run selection when dirty and interval elapsed (50 ms fast cadence in survey/camera-changing/unresolved states, 180 ms otherwise); dispatch queued tile jobs to idle workers; process bounded main-thread fallback queue; attempt pending→active swap; prune caches; reposition active meshes to `center − origin`.
6. `updateTrees(now)` — throttled to 140 ms; selects nearby level-10 tree patches (in Bird mode height = bird AGL and focus is biased ~0–520 m ahead of the bird along its flight direction, converted to radians), requests missing patches from workers when terrain is settled (`pending === 0 && resolved`), builds/removes instanced groups, counts trees + scatter props.
7. Rebuild brush ring every third frame when the cursor is active.
8. `renderer.render(scene, camera)`.
9. First time terrain is visible (or after 8 s boot timeout), hide loading overlay and show boot toast.
10. Every 300 ms update HUD: mode (`God`/`Survey`/`Bird`), altitude above sampled surface, lat/lon, tile count (+ tree count when visible), FPS, save status. In Bird mode every 80 ms also update the flight HUD (km/h, AGL, vario, heading, wing mode/flap %, load-factor bar) and toggle the stall banner.

World generation (**Generate/Random**) is separate from the frame loop: it runs synchronously on the main thread after a one-frame loading overlay (`nextPaint()`), so the UI is blocked for the duration of the bake (tests measured roughly 0.3–0.4 s for default n=128 in Node; browser timings vary).

**Source:** `game.mjs` `tick`, `updateTrees`, `generateFromSeed`; `terrain.mjs` `update`.

## Terrain pipeline and revision flow

`TerrainManager` owns all terrain meshes:

1. **`setWorld(compiled, { dirtyCaps })`** creates a new monotonically increasing revision. It never clears or hides active terrain. Any previous pending revision is discarded (geometries shared with active are preserved); unfinished tiles of the active revision are abandoned; busy worker flags are reset. Workers receive `{ type: 'world', revision, world: serializableWorld(compiled) }`.
2. **Material per revision:** generator 1 uses the shared legacy vertex-coloured `MeshStandardMaterial` (vertexColors, roughness 0.96, metalness 0); generator 2 creates a fresh `createGen2Material(sea)` with the per-fragment palette shader and `uSea`. A caller-supplied `material` overrides both. Owned materials are disposed when their revision is discarded.
3. **Dirty-cap reuse:** when an active revision exists and `dirtyCaps` is a non-empty array of `{ d, r }` (brush centre + radius in metres), every ready active tile whose conservative spherical bounds do **not** intersect any cap is carried into the pending revision as `state: 'ready'`, sharing the same `BufferGeometry` (`carried: true`). Tiles intersecting a cap, and the six roots (always requested; reused roots resolve immediately if carried), are rebuilt. Without dirtyCaps (Generate, import, undo/redo, sea-level change, boot) the revision is a full rebuild.
4. **Workers build tiles** with `buildTileData` (positions, vertex colours, indices, analytic normals, generator-2 colour attributes), transfer the typed-array buffers back, and main thread integrates payloads matching the revision/job id/descriptor into `BufferGeometry` (attributes: position, color, index, normal, plus `aH`, `aWater`, `aTemp`, `aMoist`, `aDensity`, `aDetail`, `aSlope` for gen2). Payloads without normals fall back to `computeVertexNormals`.
5. **Selection** builds a deterministic ideal quadtree plan from camera + world (`_buildPlan`): each candidate must pass the horizon/angular gate (`front > horizon − angular − 0.12`, `MAX_LEVEL = 15`) and split when `width / actualDist > SPLIT_THRESHOLD (0.26)` (survey mode near the camera probes `field.surface` for the tile-centre distance); wanted leaves are split in priority order (highest score, id tie-break) while the leaf count stays ≤ `MAX_VISIBLE = 420` (+3 leaves per split), so the plan depends only on the camera/world, not on which tiles are ready. Every plan node is added to `required`; missing plan tiles are queued immediately (coarse levels first, then nearest eye, stable id), and queued/main entries outside `required` are cancelled. A split parent stays visible until all four children are ready. `resolved` becomes true when every plan node is ready.
6. **Swap:** once pending has all six roots ready and (when active exists) its latest selection is resolved (every plan node ready), pending's ready tiles become meshes, old active meshes are removed and non-shared geometries/owned materials disposed, pending becomes active, `resolved` resets to false, and `onSwap(revision)` fires. `game.mjs` clears trees and sets `treesPending = false` on swap. If workers are missing/fail, work is rerouted to a main-thread fallback (at most 2 tiles per update or ~6 ms after the first) using the same pending→active swap; failed workers' orphan jobs are retried on main.
7. **Tree/prop patches** (`requestTreePatch(tile)`): only level-10 tiles with integer f/x/y; returns a promise resolving `{ revision, trees, rocks, bushes }` (trees `{ d, h, size, shade, kind }` with `kind` in `fir`/`pine`/`broadleaf`; rocks/bushes `{ d, h, size, shade }`) or null payloads if superseded/dead/unavailable. Tree jobs use worker slots left idle by tile dispatch; if no workers remain they fall back to `setTimeout` main-thread `buildTreePatchData`. New `setWorld` calls resolve all outstanding requests with null payloads; stale revision results are ignored.
8. **Caching:** `_prune` evicts non-visible, non-required, non-root ready entries oldest-`lastUsed` first when a revision exceeds `MAX_CACHE = 700` (headroom above the ≤558-entry plan bound plus transient in-flight/old tiles), disposing geometry unless shared with the other revision. `active` and `pending` are pruned separately; `visibleSet`, `required`, roots, and non-ready entries are not evicted, so `MAX_CACHE` is a target rather than a strict cap when required entries exceed it.
9. **`visibleMeshes()`** returns active visible meshes for picking. **`stats`** returns `{ visible, cache, pending, resolved, workers, revision, fallback, queued, inFlight }`.

**Source:** `terrain.mjs`, `terrain-core.mjs`, `terrain.worker.mjs`, `terrain-material.mjs`.

## Editing transaction flow

1. Pointer down in God view starts a gesture (`paint` or camera drag); Alt+left-click enters survey at the picked hit.
2. During a paint drag, `getHit(e)` raycasts `terrain.visibleMeshes()` first (normalizing hit + origin) and falls back to the analytic 100 km sphere. `addDab(hit)` appends `makeStroke(...)`; if the pointer moved more than `0.21·brushRadius/RADIUS` radians it inserts great-circle interpolated dabs along the path, respecting the 1,600-dab cap. `world` and `compiled` remain unchanged while dragging; the ring previews the brush footprint only.
3. On pointer up, `endGesture()` builds `next = { ...world, strokes: [...world.strokes, ...gesture.dabs] }`, computes `dirtyCaps = dabs.map(s => ({ d: s.d, r: s.r }))`, and calls `replaceWorld(next, { record: true, dirtyCaps })`. Cancel discards uncommitted dabs.
4. `replaceWorld(next, { record, dirtyCaps })`:
   - if `record`, pushes `structuredClone(world)` onto `undo`, trims to 35 (`MAX_UNDO`), clears `redo`;
   - sets `world = next`, `compiled = compileWorld(next)`;
   - clears tree cache and sets `treesPending = true` (hides vegetation until terrain swap);
   - calls `terrain.setWorld(compiled, { dirtyCaps })`;
   - if currently in Bird mode, exits to God view via `setMode('orbit')` before syncing;
   - `syncUI()` (name, seed, land, style, undo/redo disable, world-state) and `saveStatus = 'Unsaved changes'`.
5. Old active terrain stays visible while the pending revision builds. On swap, `onTerrainSwap()` sets `treesPending = false` and clears trees; `updateTrees` then requests tree patches for the new revision.
6. Generate, Random, Blank ocean, import, and sea-level changes use the same `replaceWorld` path (with `dirtyCaps: null`); Generate/Blank show toast and loading overlay as appropriate. Undo/redo push the current world onto the opposite stack and call `replaceWorld(snapshot, { record: false })` (full rebuild).
7. Name edits mutate `world.name` directly and mark unsaved with no undo entry. Sun and brush settings are transient; Land/Style/Seed controls are transient until an action writes them to a world.

One gesture is one undo action but may contain many saved dabs. `world.strokes.length` counts dabs.

**Source:** `game.mjs` `addDab`, `endGesture`, `replaceWorld`, `undoWorld`, `redoWorld`, `getHit`; `terrain.mjs` `setWorld`.

## Persistence boundary

- `save()` writes `JSON.stringify(world)` to localStorage key `living-planet-world-v2`; failure toast asks for export instead.
- `exportWorld()` writes pretty-printed JSON download `<sanitized-name>.planet.json` from the current canonical world.
- Startup restore reads v2, falls back to v1 migration, validates through `validateWorld`; failures back up raw text to `<key>-backup` with a visible boot toast.
- Import enforces `file.size <= 2,500,000` bytes, parses, validates, canonicalizes, and replaces the world as an undoable action.
- No autosave, multi-slot library, transactional storage, or cloud sync. Undo/redo snapshots include the encoded grid and are memory-only.

**Source:** `world.mjs` `validateWorld`; `game.mjs` `readStoredWorld`, `save`, `exportWorld`, import handler.

## Debug surface

`window.planetDebug`:

```js
planetDebug.getWorld()
// Structured clone of the serializable canonical v2 world; editing it does not edit the game.

planetDebug.sample([0, 0, 1])
// Normalizes the direction and returns the authoritative field sample (gen1: 6 keys; gen2: + water).

planetDebug.stats()
// { mode, tiles, cache, trees, treesVisible, radius, eye, generator, pending, resolved, workers, fallback, bird }
// bird = { visible, active, position, speed, kmh, altitude, verticalSpeed, headingDeg, bankDeg, angleOfAttack,
//          flightPathDeg, commandedFlightPathDeg, lift, drag, thrust, loadFactor, stalled, grounded, crashed,
//          impactSpeed, contactCount, flapPower, tuckPower, brakePower, crashPending, cameraFov }
```

- `tiles` = selected visible active patches; `cache` = active + pending cache entries; `trees` = currently loaded nearby tree count (0 while pending); `eye` = canonical planet-centred metres.
- `generator` = `world.generator`; `pending` = unfinished build entries or 1 while a revision/selection is pending; `resolved` = true when active is displayed with no pending swap/unfinished builds and all nodes of its latest plan are ready (`undefined` only if a custom TerrainManager lacks it); `workers` = healthy worker slots; `fallback` = true when no workers are healthy or main-thread builds are queued/running.
- Browser QA uses `waitSettled` = `tiles > 0 && pending === 0 && (resolved === undefined || resolved)`.

## Extension seams for the next agent

1. Keep the pure modules (`core`, `v1`, `grid`, `gen2`, `world`, `terrain-core`) free of Three.js/DOM so tests and workers stay cheap.
2. Version any change to generator 2 evaluation, climate, colour, tree rules, or grid recipe; keep generator 1 locked. New generator revisions should bump `GENERATOR`/`VERSION` or add an explicit evaluator module behind `compileWorld`/`field` dispatch.
3. New worker job types must follow the existing pattern: revision-tagged `world` first, monotonic revision checks in worker and main thread, transferable buffers, stale results ignored, main-thread fallback bounded.
4. Terrain material changes for gen2 should update both `terrainColorV2` (CPU/test reference) and `terrain-material.mjs` GLSL (GPU), plus `tests/terrain.test.mjs`.
5. Dirty-region reuse currently assumes an edit's influence is confined to its dab caps; edits with broader side effects (e.g. dynamic hydrology, sea-level change) must pass `dirtyCaps: null` or extend the dependency model.
6. Physics/creature controllers should consume canonical `field` samples plus validated local collision meshes, not render meshes alone. Bird flight demonstrates the pattern: pure planet-centred state with a `surface(dir)` callback, deterministic substeps, no Three.js imports; its renderer adapter lives in `game.mjs`/`bird-assets.mjs`. Terrain readiness can use `stats.resolved` / `onSwap`.
7. Persistence extensions (camera, bird pose, bookmarks, simulation state) need explicit versioning and tests; do not store derived terrain/tree/Three.js objects. Flight state is deliberately ephemeral in v0.5.0.

Before any major refactor, preserve generator-1 golden compatibility, example worlds, and the existing deterministic tests. Code existence and CPU tests do not establish visual LOD quality, continuous collision, or hardware performance.
