# Rendering, terrain engine, cameras, and input — v0.5.0

This maps the behavior of `project/src/terrain-core.mjs`, `terrain-material.mjs`, `terrain.worker.mjs`, `terrain.mjs`, `bird-flight.mjs`, `bird-assets.mjs`, and `game.mjs`. Pure world generation is documented in [04-WORLD-GENERATION.md](04-WORLD-GENERATION.md). Browser QA evidence is in [verification/VERIFICATION-REPORT.md](../verification/VERIFICATION-REPORT.md).

## 1. Renderer and scene composition

| Component | Configuration |
|---|---|
| Renderer | `THREE.WebGLRenderer`, antialias, high-performance preference |
| Pixel ratio | `min(devicePixelRatio or 1, 1.6)` |
| Output | sRGB color space, ACES filmic tone mapping, exposure 1.2 |
| Camera | Perspective, far 3,500,000 m. God/Explore: 49° vertical FOV, near 0.7 m (0.12 m in survey below 120 m). Bird chase: 52° base FOV scaled by speed (+16° max) and tuck (+3°), near 0.18 m |
| Generator 1 terrain material | Shared `MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 })` — legacy vertex colours |
| Generator 2 terrain material | Fresh `MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 })` per revision, patched by `createGen2Material(sea)` with a per-fragment colour shader and `uSea` uniform |
| Ambient light | Hemisphere light sky `0xb6d8f5`, ground `0x2f4a40`, intensity 1.45 |
| Sun | Directional light `0xffe7bd`, intensity 2.9; slider rotates azimuth via `(sin a×10000, 6800, cos a×10000)` |
| Fill light | Cool directional light `0x86aee0`, intensity 0.5, opposite the sun (`(−sin a×8000, 3200, −cos a×8000)`), keeping night-side terrain and forests readable |
| Atmosphere | Additive transparent sphere radius 102,350 m with sun-direction limb shader: blue day limb, warm twilight terminator, dim night side |
| Stars | 2,600 seeded points on a distant sphere with per-star brightness/temperature tints (vertex colours), 1.55 px, opacity 0.85 (dimmed with survey sky) |
| Brush ring | 96-segment line loop, depth test disabled, lifted above sampled surface |
| Bird avatar | `createBird()` rig from `bird-assets.mjs`: procedural golden-eagle-style raptor, 1,980 triangles, 2.1 m wingspan, ~0.9 m beak-to-tail; 3 cached materials (double-sided flat-shaded vertex-colour feathers roughness 0.82; vertex-colour keratin roughness 0.42; glossy eyes roughness 0.14); positioned at planet-centred physics `position − origin` |
| Flight HUD / banner | DOM glass rail (`#flight-hud`: airspeed km/h, AGL, vario, heading, wing mode/flap %, load-factor bar), help strip (`#flight-help`), alert banner (`#stall-banner`), touch pad (`#bird-pad`) |

There is no WebGPU renderer, post-processing chain, cloud system, shadow map, texture/GLTF pipeline, or separate physical sky. The player raptor is assembled from procedural meshes (body, head+beak+eyes, feet, tail, and two split inner/outer wings per side) using three cached vertex-colour materials, lit by the same sun/hemisphere/fill lights, with no shadow casting. Trees, shrubs and boulders use procedural merged low-poly geometries from `tree-assets.mjs` (flared drooping-whorl firs, curved-trunk umbrella pines, forked clustered broadleaves, clustered bush blobs and faceted boulders; flat-shaded, baked vertex colours + per-instance tint/roll). A caller-supplied `material` option to `TerrainManager` overrides both terrain materials.

**Source:** `game.mjs` scene setup, `setSun`; `terrain.mjs` constructor and `_materialForWorld`; `terrain-material.mjs`.

## 2. Terrain tile representation

A tile descriptor has the same shape as v0.1 plus worker-friendly `center`:

```text
{ f, l, x, y, u, v, size, d, id, center: {x,y,z}, width }
```

- `f` face 0–5, `l` level, `x,y` tile index, `u,v,size` face footprint from `tileBounds(level,x,y)`, `d` centre direction, `id` `face/level/x/y`, `center = d×RADIUS`, `width = size×RADIUS` (nominal plane width for LOD scoring).

`buildTileData(compiled, tile)` (pure, no Three.js) returns typed arrays:

- **Geometry layout:** `TILE_N = 32` → 33×33 = 1089 top samples, 32×32×2 = 2048 top triangles (6144 indices); 128 skirt vertices (perimeter of 32 cells per side) lowered by `depth = clamp(width×0.055, 1, 350)` m giving 128 skirt triangles (768 indices). Total **1217 vertices, 6912 indices** (2304 triangles). At level 15, nominal tile width is ≈6.10 m and sample spacing ≈0.19 m. Perimeter walk order: top row, right column, bottom row reversed, left column reversed. Winding: top `(a, b, c)` and `(b, e, c)` with `a = y·33 + x`, `b = a+1`, `c = a+33`, `e = c+1`; skirt quads `(perimeter[i], base+i, perimeter[j])` etc. Positions are local to `tile.center`: `d×(RADIUS + sample.surface) − center`. The layout/winding/skirt rules are the same as v0.1 with the sample grid raised from 20 to 32 quads per edge for smoother silhouettes and more detail per tile.
- **Vertex colours:** `colors` always contains `terrainColor(sample, compiled, d)` per vertex (generator 1 legacy palette or generator 2 `terrainColorV2`); skirt vertices use 0.8× the perimeter colour. Generator 2's shader ignores these colours but they remain for compatibility/fallback.
- **Analytic normals (new):** for each top vertex, two extra `field()` samples are taken at `faceDirection(f, uu + normalStep, vv)` and `faceDirection(f, uu, vv + normalStep)` with `normalStep = (size / TILE_N) × 0.35` in face coordinates. The normalized cross product of the two surface-tangent vectors gives the normal, flipped to point outward (`dot(normal, d) >= 0`), with the radial direction as a degenerate fallback. Because the parameter step is in cube-face coordinates, normals are continuous across tile edges and cube-face edges and do not depend on neighbouring tile LODs. Skirt vertices copy their perimeter vertex's normal. This costs two extra field evaluations per vertex (three total).
- **Generator 2 colour attributes (new):** seven per-vertex float arrays over all 1217 vertices (skirts copy perimeter values):
  - `aH = sample.h`
  - `aWater = sample.water` (water surface level; sea level on dry land above sea)
  - `aTemp = sample.temperature`
  - `aMoist = sample.moisture`
  - `aDensity = treeDensity(seed, d)`
  - `aDetail = 1 + fbm(d, 80, seed + 309, 3)×0.35 + sample.rough×0.003`
  - `aSlope = clamp(1 − dot(analyticNormal, d), 0, 1)` (0 on a sphere-flat plain, larger on steep terrain)

  These feed the per-fragment gen2 shader so coastlines, biome blends, and water edges are smooth across triangles instead of interpolating final RGB per vertex; `aSlope` drives render-only rock exposure and snow settling on steep faces.
- **Result:** `{ positions, colors, indices, normals }` plus the seven attributes for generator-2 worlds. The terrain worker transfers all buffers.

Skirts remain a visual gap-hiding measure; there is no geomorphing, hysteresis, neighbour-level balancing, or collider generation.

**Source:** `terrain-core.mjs` `TILE_N`, `tileDesc`, `rootTiles`, `buildTileData`.

## 3. Generator 2 fragment-shader material (`terrain-material.mjs`)

`createGen2Material(sea)` creates a `MeshStandardMaterial` named `LivingPlanetGen2Terrain` and hooks `onBeforeCompile`:

- **Vertex shader:** after `#include <common>` declares seven attributes (`aH`, `aWater`, `aTemp`, `aMoist`, `aDensity`, `aDetail`, `aSlope`); after `#include <begin_vertex>` copies them to varyings (`vLpH`, `vLpWater`, `vLpTemp`, `vLpMoist`, `vLpDensity`, `vLpDetail`, `vLpSlope`).
- **Fragment shader:** after `#include <common>` adds `uniform float uSea`, the varyings, and palette constants embedded at module load from `PALETTE` in `gen2.mjs` (so CPU palette and GPU palette cannot drift). It defines `lpSmooth`, `lpWaterColor`, and `lpColor` implementing the same recipes as `terrainColorV2` / `landTones` (ocean shoal/shallow/mid/deep by depth, freshwater lake/river tint, `landWeights` normalized blend, density-varied biome tones for forest/grass/savanna/desert/tundra, sand shore fringe, strata rock blend, noise-shifted snow line). On top of the CPU colour path it adds render-only relief shading from `vLpSlope`:
  - `steep = lpSmooth((vLpSlope − 0.022)/0.15)` exposes stratified rock on steep faces (`rockAmt` grows with steepness and height, slightly reduced on polar snow);
  - alpine snow `lpSmooth((hRel − 2450 + snowNoise×500)/1300) × (1 − 0.72·steep)` settles in gentler high ground while ridges stay rocky.

  It also blends land and water colour with an anti-aliased shoreline band:

  ```glsl
  float wm = lpSmooth(clamp((depth + 0.6) / 1.2, 0.0, 1.0));
  vec3 col = mix(landCol, waterCol, wm) * vLpDetail;
  ```

- `#include <color_fragment>` is replaced with `diffuseColor.rgb *= lpColor();`.
- `#include <roughnessmap_fragment>` is extended after the standard chunk so water gets lower roughness (`mix(roughnessFactor, 0.58 + 0.10·clamp(1 − vLpDetail), lpWetMask)` where `lpWetMask` smooths the signed water depth). This gives the directional sun a broad specular glint on oceans and lakes; terrain stays matte.
- The shader chunks are found by canonical Three.js include tokens; creation throws if a required token is missing (would indicate a Three.js version mismatch).
- `customProgramCacheKey = () => 'lp-gen2-material'`; `userData.lpSea = sea`.
- Each revision owns its material (so `uSea` matches that world); swapping/discarding a revision disposes owned gen2 materials. The legacy generator-1 material is shared and disposed with the manager.
- The shader ignores the geometry `color` attribute; it relies on the seven attributes and normals. Missing include tokens or partial generator-2 attribute sets are treated as errors (manager payload validation falls back/worker fails if malformed).

**Tests:** `terrain.test.mjs` checks that generator-2 tiles carry all seven attributes across top and skirt vertices and that the material source injects the attributes, uniform, palette tokens, slope shading and water-roughness override.

## 4. TerrainManager worker pipeline

Constructor options: `{ group, material?, createWorker?, onSwap?, workerCount? }`. Default workers = `clamp(hardwareConcurrency − 1, 1, 4)`; `workerCount` is clamped 0–16. Default worker creation: if `globalThis.__LP_WORKER_SOURCE__` is a non-empty string (set by the standalone HTML builder), it creates a Blob URL module worker from that embedded source; otherwise it loads `new Worker(new URL('./terrain.worker.mjs', import.meta.url), { type: 'module' })`.

### Worker protocol

Main → worker:

- `{ type: 'world', revision, world }` — compile and remember a serialisable world (no `_` keys; strokes reduced to `{tool,d,r,s}`). Older revisions ignored (`revision < currentRevision`); older compiled worlds are released.
- `{ type: 'build', revision, id, tile }` — build one tile (descriptor fields above). Requests for an older/unknown revision are ignored or reported as errors; stale revisions never apply.
- `{ type: 'trees', revision, id, tile }` — evaluate one 16×16 level-10 tree patch; `tile.l` must be 10.

Worker → main:

- `{ type: 'ready', revision }`
- `{ type: 'tile', revision, id, positions, colors, indices, normals, center, width, f, l, x, y, aH?, aWater?, aTemp?, aMoist?, aDensity?, aDetail?, aSlope? }` with all buffers transferred.
- `{ type: 'trees', revision, id, trees }` where each tree is `{ d:[x,y,z], h, size, shade }`.
- `{ type: 'error', revision, id, message }` on invalid requests/descriptors or exceptions.

The worker compiles its own `compileWorld(world)` copy (including grid decode; generator 2 grids are decoded from the base64 once per revision). It imports `world.mjs`/`terrain-core.mjs`; those modules import no Three.js/DOM. In Node tests the worker and manager modules pass `node --check`.

### Revision swap and dirty caps

- `setWorld(compiled, { dirtyCaps } = {})` increments the revision sequence. Active terrain is never cleared or hidden. Older pending revisions are discarded (shared active geometries kept); unfinished active tiles are abandoned. Workers receive the new `world` message; busy slots are reset and stale job results/messages are rejected by `(kind, revision, id, descriptor)` checks and payload validation (positions/colors length `1217×3 = 3651`, indices `6912`, optional normals `1217×3`, and all-or-none gen2 attributes length `1217`).
- **Full rebuild** when `dirtyCaps` is null/omitted/empty, when there is no active revision, or for non-paint world changes. Six roots are always requested (pending revision needs all six ready).
- **Dirty-cap reuse:** when active exists and `dirtyCaps = [{ d, r }, …]` is non-empty, every ready active tile whose conservative spherical bounds do not intersect any cap is copied into the pending revision as ready, reusing the same `BufferGeometry` object (never duplicated/disposed while shared). `tilesIntersectCaps(tile, caps)` computes tile centre direction and angular radius from its four corners (+1e-6 rad margin) and checks `angle(center, capDir) <= tileAngularRadius + cap.r/RADIUS + 1e-9` via cosine. Tiles intersecting a cap are rebuilt. Roots are still "requested", but carried roots already exist as ready so no work is queued for them. Pruning checks the other revision's geometry references before disposing shared geometry.
- **Atomic swap:** pending becomes active only when all six roots are ready and, if an active revision exists, the pending selection pass reports `resolved` (no missing roots and no pending coverage of split-worthy tiles). On swap, meshes are created for every ready pending tile, old active meshes/geometries owned materials are disposed (geometries carried into the new revision are kept), the new selection becomes visible, and `onSwap(revision)` fires. `resolved` resets false so the new active selection is re-evaluated at the fast cadence.
- **Request scheduling:** each selection pass builds the deterministic plan (see §5), adds every plan node to `required`, queues all missing plan tiles immediately (workers sort coarse level first, then nearest eye, then stable id), and cancels queued/main entries not in `required`. Tile results for tiles outside `required` are integrated into cache but do not mark selection dirty. Tile jobs take priority over tree jobs.
- **Fallback:** if a worker fails, its in-flight job is returned to the main queue; if no workers remain, all queued work (tiles and tree requests) moves to main. `_processMainQueue` builds at most 2 tiles per `update`, stopping after the first if 6 ms elapsed, using `buildTileData` + the same payload/geometry path and pending→active swap rule. `fallback` in stats is true when no workers are healthy or main-thread tile builds are queued/running. If Web Workers are unavailable at construction, slots are empty and everything uses this fallback.
- **Stats (`terrain.stats`):** `{ visible, cache, pending, resolved, workers, revision, fallback, queued, inFlight }`.
  - `visible` = active visible meshes; `cache` = active + pending tile-entry counts; `workers` = healthy slots; `inFlight` = busy workers; `queued` = queued/main unfinished entries of the build state.
  - `pending` = unfinished entries (queued/main/building) of pending-or-active state, forced to at least 1 while a pending revision exists or while an orbit-mode selection is scheduled.
  - `resolved` = active exists, no pending revision, active's last request-driven selection had every plan node ready (`state.resolved = !planPending`), selection is not dirty, and no unfinished builds remain. `game.mjs` exposes `stats.resolved` in `planetDebug.stats()` and tree requests wait for `pending === 0 && resolved`.

### Disposal

`dispose()` terminates workers, resolves outstanding tree requests with `trees: null`, removes meshes, and disposes owned geometries/materials and the legacy material if owned.

**Source:** `terrain.mjs` `setWorld`, `update`, `_selectRevision`, `_runSelection`, `_onWorkerMessage`, `_dispatch`, `_dispatchTreeJobs`, `_processMainQueue`, `_maybeSwap`, `_swap`, `_prune`, `requestTreePatch`, `stats`, `dispose`; `terrain.worker.mjs`; `terrain-core.mjs` `tilesIntersectCaps`.

## 5. Quadtree plan, scoring, and limits

| Constant | Value | Meaning |
|---|---:|---|
| `TILE_N` | 32 | Quads per tile edge (33×33 samples; 1217 vertices incl. skirt) |
| `MAX_LEVEL` | 15 | Maximum refinement depth (nominal tile width ≈ 6.10 m, sample spacing ≈ 0.19 m) |
| `MAX_VISIBLE` | 420 | Maximum visible leaf count in the ideal plan |
| `MAX_CACHE` | 700 | Pruning target per revision (active and pending pruned separately) |
| `SELECT_INTERVAL_MS` | 180 ms | Minimum interval between selection passes (settled orbit) |
| `SELECT_FAST_INTERVAL_MS` | 50 ms | Interval for survey mode, camera changes, or unresolved pending/active coverage |
| `SPLIT_THRESHOLD` | 0.26 | Nominal tile width / adjusted camera distance needed to split |
| `HORIZON_GAP` | 0.12 | Angular allowance past the horizon heuristic |
| `ANGULAR_SCALE` | 0.9 | Multiplier on cube-face tile `size` for horizon gate |
| `CAMERA_EPSILON` | 1e-3 m | Eye movement below this does not dirty selection |

### Deterministic ideal plan (`_buildPlan`)

Selection no longer depends on which tiles happen to be cached or ready. Each selection pass builds a deterministic quadtree plan from the camera and world alone:

1. Each candidate tile is evaluated with `_evaluatePlanTile`: `front = dot(eyeDir, tile.d)`, `horizon = RADIUS / max(RADIUS+1, eyeR)`, `angular = size×0.9`; a tile can be split only if `l < MAX_LEVEL` and `front > horizon − angular − 0.12`.
2. In survey mode with `front > 0.999`, it also samples `field(compiled, tile.d).surface` and uses the smaller of the base-centre distance and the distance to the height-adjusted centre.
3. `score = tile.width / actualDist`; the tile wants splitting when `score > 0.26`.
4. Starting from the six roots (6 leaves), the plan repeatedly splits the highest-score wanted leaf (id tie-break) — removing one leaf and adding four children, i.e. +3 leaves — while `leafCount + 3 <= MAX_VISIBLE` (420). This spends the leaf budget on the largest on-screen tiles. When the natural tree fits the budget (typical orbit view), it matches the v0.1 recursive selection; at low altitude the budget prioritizes nearby/large tiles instead of depth-first traversal order.
5. A plan has at most 420 leaves and at most `(420 − 6)/3 = 138` internal nodes → ≤ 558 entries. `MAX_CACHE = 700` provides headroom for in-flight/old tiles so active plan dependencies are not evicted.

### Display and readiness (`_selectRevision`)

- Every node of the plan (visible leaves, ancestors, and requested children) is added to `state.required`; in request mode missing plan tiles are queued immediately so workers stay busy without waiting one selection interval per level. Plan tiles outside `required` are cancelled from queued/main queues.
- Traversal visits roots in face order: if a split node's four children are all ready, it descends into them; otherwise its ready parent stays visible as fallback. If a child is permanently `failed`, the parent remains visible.
- `planPending` is true while any plan node is not ready/`failed`; `state.resolved = !planPending`. `pending`/`resolved` in stats combine this with pending revision/selection-dirty/unfinished-build state.
- `_integrateTile` only marks selection dirty if the completed tile is in `state.required` (stale in-flight work does not trigger extra passes).
- Pruning never evicts `visibleSet`, `state.required`, roots (`l <= 0`), or non-ready entries; non-required cached tiles are evicted oldest-`lastUsed` first above `MAX_CACHE`, disposing geometry unless shared with the other revision. `MAX_CACHE` is therefore a target rather than an absolute cap when the required plan plus in-flight tiles exceed it, but the plan bound (≤558 entries) leaves deliberate headroom.

The horizon test gates refinement, not back-face removal; back faces keep coarse representatives and Three.js culling participates. Swap refreshes the pending selection from ready tiles only (`_selectRevision(pending, false, false, _buildPlan())`), so a swapped revision always shows at least its six roots and any ready refined plan tiles.

**Source:** `terrain.mjs` constants, `_evaluatePlanTile`, `_buildPlan`, `_selectRevision`, `_runSelection`, `_maybeSwap`, `_prune`.

## 6. Camera-relative rendering

`worldEye` is the canonical planet-centred camera position. Every frame `origin.copy(worldEye)`, the Three.js camera sits at `(0,0,0)`, and every active terrain mesh and tree group is positioned at `tile.center − origin` (or `group center − origin`). Local vertex buffers are unchanged. The atmosphere sphere is at `−origin`; stars and the directional light/target remain scene-fixed (the light direction vector is unchanged by origin shifts). Near plane becomes 0.12 m only in survey below 120 m height; far plane stays 3,500,000 m. There is no local physics frame/origin-shift event system yet.

**Source:** `game.mjs` `updateCamera`; `terrain.mjs` `_positionActive`, `_swap`.

## 7. Near-field vegetation renderer (worker tree patches)

Permanent tree placement is defined by `treeAt()` in `world.mjs` (generator 2 uses `treeAtV2`: forest biome, above `sea + 35`, no inland water, `hash <= 0.85 × treeDensity(seed,d)`; generator 1 keeps its 0.76 rule and four-biome check).

### Patch structure

- Tree/prop patches are level-10 cube-face tiles: 1024×1024 patches per face; each patch evaluates `TREE_CELLS = 16` candidates per axis (256 cells), matching the permanent per-face `TREE_GRID = 16384` lattice. `buildTreePatchData(compiled, tile)` calls `scatterAt` once per cell (one field sample) in Y-major/X-minor order and returns `{ trees: [{ d:[x,y,z], h, size, shade, kind }], rocks: [{ d, h, size, shade }], bushes: [{ d, h, size, shade }], count }`. Generator 2 sets tree `kind` to `fir`, `pine`, or `broadleaf` from climate plus a stable hash; generator 1 returns trees with kind `fir` and empty prop lists. Deterministic order preserves identity of positions/appearance.
- **Rebuilt procedural asset library (`tree-assets.mjs`):** five merged, non-indexed, vertex-coloured, flat-shaded low-poly geometries share one `MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true })`. Generation is deterministic with position-hashed organic jitter and baked linear-RGB vertex colours (dark-underside to sunlit-top gradients plus mottling):
  - *fir* — flared 6-sided bark trunk (two tapered segments) plus seven drooping star-shaped bough whorls built as custom jagged skirts (bottom tiers wider and darker, small lighter spire); ~128 triangles, height ≈1.19 units;
  - *pine* — three-segment gently curved stem with bare lower trunk, two visible supporting limbs and four flattened faceted umbrella canopy pads in warm yellow-greens; ~126 triangles, height ≈1.2 units;
  - *broadleaf* — three-segment flared trunk, four visible forked scaffold branches entering five clustered, irregularly swollen icosahedron canopy lobes; ~168 triangles, width ≈0.8, height ≈1.2 units;
  - *bush* — four compact faceted leaf blobs in dark-to-bright greens; 80 triangles, height ≈0.35 units before scale;
  - *rock* — three differently rotated/deformed boulder chunks merged into one mesh (~60 triangles), cool-dark bases and sun-bleached warm top flecks.
  The geometry origin is the trunk/prop base; per-instance colour (`setColorAt`) multiplies baked colours by a near-white tint (`lum ≈ 0.76–1.20` with small warm/cool hue shifts) for natural variation.
- `buildTreeGroup(t, trees, rocks, bushes)` groups trees by species and creates up to three top-level tree `InstancedMesh` draws plus optionally one rock and one bush `InstancedMesh` per populated patch inside a `THREE.Group`; empty patches create no group. Instances align local Y to the radial direction and apply a deterministic roll around that axis, sink the base slightly, and use non-uniform scale variation (trees `size × (0.84–1.12)`, props by their metre size). Tree top ≈ `0.95–1.25 × size`; `size ∈ [3.5, 10.5)`.
- No tree collider, animation, wind, impostors, or canopy LOD; distant forests are represented by the terrain forest colour, which modulates by the same `treeDensity` field used for occupancy so colour and near-field density agree. Ground props share the 200-patch local coverage window and 1,300 m clearance cutoff.

### Selection and worker requests

`updateTrees(now)` runs at most every `TREE_UPDATE_MS = 140 ms`:

- If `treesPending` (terrain revision not yet swapped), vegetation is hidden and count is 0.
- Height above surface is `surveyHeight` in survey or `orbitAlt − field(...).surface` in orbit. If `h > TREE_MAX_CLEARANCE = 1300 m`, vegetation is hidden and the function returns (cached groups remain).
- **Focus direction:** in orbit, straight down from the camera; in survey, biased toward the view direction: `down = −forward·normal`; if `down > 0.08`, `limit = 850 + clamp(surveyHeight, 0, 900)×0.55`, target = `eye + forward × min(limit×0.85, surveyHeight/down)`, normalized. This fills the view with trees ahead instead of only beneath the camera.
- Candidate patches are gathered within ±1.04 face projection of the focus direction using a cell radius `ceil(limit / TREE_PATCH_WIDTH) + 2` with `TREE_PATCH_WIDTH = 195` (approximate level-10 patch width in metres), accepted when patch centre distance to focus centre `< limit + 140`, sorted nearest-first, and sliced to `TREE_PATCH_LIMIT = 200`.
- Cached groups for patches no longer selected or from an older `treeRevision` are removed from the scene (instanced meshes disposed via `dispose?.()`).
- **Requests:** only when terrain is settled (`terrain.stats.pending === 0` and `resolved !== false`), up to `TREE_REQUESTS_PER_UPDATE = 16` new patches are requested per update via `terrain.requestTreePatch(t)` (promise). Pending entries are tracked in `treeCache` and contribute 0 to `treeCount` until resolved.
- `TerrainManager.requestTreePatch(tile)` validates a level-10 descriptor with integer `f,x,y`, returns a promise resolving `{ revision, trees, rocks, bushes }` or `{ revision, trees: null, rocks: null, bushes: null }` if superseded/disposed/unavailable. Tree jobs are posted to idle workers (`{ type:'trees', revision, id, tile }`) only after tile jobs are dispatched; if workers are unavailable/busy-failed, requests run on the main thread via `setTimeout(0)` using `buildTreePatchData`. `setWorld` resolves all outstanding requests with null payloads. Worker results are validated (`normalizeTreeList` for species kinds `fir`/`pine`/`broadleaf` with legacy `conifer` mapped to `fir`; `normalizePropList` for rocks/bushes) and matched to the slot's active job/revision/id; malformed results fail the worker and reschedule.
- Callback checks `revision === treeRevision` and `result.revision === terrain.stats.revision`; valid non-empty lists build the instanced group immediately; failures delete the cache entry so a later update retries.
- `clearTrees()` runs on world replacement and on terrain swap (`onSwap` sets `treesPending = false` first), incrementing `treeRevision` so stale promises are ignored. While `treesPending`, vegetation stays hidden.
- `treeCount` is the sum of loaded non-pending patch counts; HUD shows `N trees` alongside tile count when vegetation is visible.

Remaining limits: abrupt 1,300 m clearance cutoff and abrupt per-patch appearance (instanced groups appear when their worker result arrives); 200-patch selection cap (visible as a soft forest-coverage disc in survey views); no cross-face tree continuity guarantees beyond deterministic lattice; total instance cost on low-end hardware is unmeasured.

**Source:** `game.mjs` tree constants, `buildTreeGroup`, `treeFocusDirection`, `updateTrees`, `clearTrees`, `onTerrainSwap`; `tree-assets.mjs` `getTreeAssets`, `buildFirGeometry`, `buildPineGeometry`, `buildBroadleafGeometry`, `buildBushGeometry`, `buildRockGeometry`; `terrain-core.mjs` `TREE_LEVEL`, `TREE_CELLS`, `TREE_GRID`, `buildTreePatchData`; `terrain.worker.mjs` `handleTrees`; `terrain.mjs` `requestTreePatch`, `_dispatchTreeJobs`, `_scheduleTreeOnMain`.

## 8. Atmosphere and background

Atmosphere sphere at 102,350 m, additive front-side rim shader visible only when altitude above base radius exceeds `RADIUS×0.035 = 3500 m`. The limb computes `rim = pow(1 − max(0, dot(normal, viewDir)), 3.1)` and modulates colour/opacity by the sun direction (`uSunDir = normalize(sun.position)`, updated by `setSun`): day side blue (`#1a4a99`–`#2e78f0`-ish linear mix), twilight band blended toward warm orange, night side deep blue and dim (`alpha = rim × (0.16 + 0.42·day + 0.55·twilight)`). In survey, `sky = clamp(1 − surveyHeight/17000, 0, 1)`; in Bird mode it is `clamp(1 − cameraAGL/17000, 0, 1)` from the chase eye. This lerps background from `#040911` to `#81aabf` by `sky×0.65` and dims the star field by `(1 − sky)` (opacity 0.85 base). Mode/altitude transitions can still pop (LP-12).

## 9. God/orbit camera

Initial longitude 0.47 rad, latitude 0.25 rad, altitude 168,000 m; direction `(sin lon·cos lat, sin lat, cos lon·cos lat)`; camera at `d×(RADIUS + orbitAlt)` looking at the planet centre, up from `basis(d)`. Altitude clamps `max(110, sampledSurface + 45) … 510000`. Right/middle/Shift-left drag or Rotate tool changes lon by `−dx×0.005`, lat by `+dy×0.005` clamped inside ±π/2; wheel/± zoom multiplies altitude by `exp(clamp(delta,−220,220)×0.0015)` or 0.7/1.43. Orbit remains a centre-looking camera at all altitudes.

## 10. Survey camera

Entering survey (Alt-click hit or Explore button) sets `normal` to the target/current direction, height 3,200 m above sampled surface, pitch −0.24, yaw 0.25, hides the panel, shows crosshair, and on narrow screens shows the movement pad. Movement uses tangent basis `{e,n}` from `basis(normal)`: heading = `n·cos yaw + e·sin yaw`, right = `e·cos yaw − n·sin yaw`; WASD/arrows combine and normalize; speed `(22 + 0.075×surveyHeight) × (Shift ? 5 : 1)` m/s; normal advances by `movement × speed × dt / RADIUS`. Q/E change height by `max(12, 0.8×surveyHeight)×dt`, clamped 3–60,000 m. Look drag changes yaw by `−dx×0.004`, pitch by `−dy×0.004` clamped ±1.45 rad. Camera origin = `normal × (RADIUS + field.surface + surveyHeight)`; it is a height-following free camera with no collision. Returning to God view derives orbit lon/lat from `normal` and sets orbit altitude `max(8000, surveyHeight + surface + 5000)`. Near the exact poles `basis()` falls back to fixed X, so heading continuity across poles is still unproven (LP-10).

## 10B. Bird mode — physics, raptor rig and chase camera (v0.5.0)

### Flight model (`bird-flight.mjs`, pure JS, no Three.js/DOM)

- **State & coordinates:** planet-centred Float64 position `p` (m), velocity `v` (m/s), bank φ (rad, + right), smoothed pitch input, flap/tuck/brake powers, flap phase, time, cached surface elevation and contact flags. `createBirdFlight({direction, forward, altitude, speed, surface?, seaLevel?})`; `reset()`; `step(dt, {pitch, bank, flap, tuck, brake}, {surface, seaLevel})` → fresh telemetry; `telemetry()` recomputes from state.
- **Constants (`BIRD_LIMITS`):** mass 3.6 kg, wing area 0.62 m², g 9.81 m/s², ρ0 1.225 kg/m³, scale height 8,500 m, CL0 0.06, CLα 4.2/rad, α_stall 0.235 rad (negative stall −0.22), stall span 0.12 with 55% lift drop + 1.35·stall² drag, CD0 0.032, induced k 0.047, max thrust 10.5 N fading to zero at 58 m/s, flap lift boost 12%, 60° max bank, roll rate 2.8 rad/s, auto-level 1.9 rad/s, tuck drag 0.55× / area 0.88× / thrust 0.7×, brake drag 2.8× / area 1.08×, soft speed cap 92 m/s, ceiling 20 km, minimum clearance 1.2 m, crash impact threshold 2.5 m/s, dt capped 0.25 s, substeps ≤ 1/120 s.
- **Aerodynamics:** `aeroCoefficients(α, {tuck, brake})` returns `{cl, cd, cd0, cdInduced, cdStall, stall, areaScale, dragScale}`. `ρ = 1.225·exp(−max(0, elevationAboveSea)/8500)`, `q = ½ρV²`. Forces: gravity toward planet centre; lift perpendicular to velocity (rolled by bank: `up0·cosφ + rightLevel·sinφ`); drag opposite velocity; thrust along velocity. Semi-implicit Euler.
- **Pitch control / stability-augmented trim:** pilot pitch commands a flight-path angle `γ_cmd = clamp(glideGamma(−0.10 rad) + pitch·(pitch≥0 ? +0.24 : −0.55) + flapPower·+0.10 + tuckPower·−0.06 + brakePower·+0.025, −1.15, 0.75)`. A trim loop requests normal acceleration `a_N = clamp(V(γ_cmd−γ)/0.42, ±24)`, lift `L_req = m(g cosγ + a_N)/max(0.35, cosφ)` clamped to −0.8…+3.5 weight, solves the lift curve for α (bounded just past stall: ±α_stall ±0.045), then computes the real lift/drag forces. This means neutral flight is a steady −5.7° glide; **Space** raises trim to level and adds thrust; **W+Space** climbs ~14°; **W** alone bleeds speed until lift collapses (stall); **S** dives ~−37°; bank adds 1/cosφ load so hard turns cost induced drag and speed. Stalled = stall severity > 0.02 or speed below 1.02× stall speed.
- **Contact:** one `surface(dir)` callback per public step after integration (returns surface elevation above `RADIUS` or `{surface}`; must be finite). If `radius < RADIUS + surface + 1.2 m`, position snaps to that radius, inward radial velocity is cancelled, tangential speed ×0.25, `grounded` set, `contactCount` increments and `crashed` latches when impact >2.5 m/s. Soft ceiling clamps radius. `dt=0` is identity; validation/callback failure leaves prior state untouched.
- **Telemetry:** time, position/velocity arrays, speed, verticalSpeed, altitude (AGL), elevation, radius, surfaceElevation, seaLevel, airDensity, densityAltitude, angleOfAttack, bank/bankDeg, headingDeg, flightPathAngle/Deg, commandedFlightPathDeg, pitchInput, lift/drag/thrust, loadFactor, glideRatio, stallSeverity, stallSpeed, stalled, grounded, crashed, impactSpeed, contactCount, flapPower, flapPhase, tuckPower, brakePower, controls (raw parsed inputs), energy, orientation `{left, up, forward, quaternion, flightForward, radialUp}` (orthonormal, quaternion for Three.js root).

### Raptor rig (`bird-assets.mjs`)

- Local frame **+Z forward, +Y dorsal up, +X bird's left**, origin at body centre. `buildBirdBodyGeometry` (9-sided lofted rings with dark back / cream belly / golden flanks), `buildBirdHeadGeometry` (8-sided head with cheek/throat/malar colours + five nape hackles), `buildBirdBeakGeometry` (6-sided hooked rings, golden base → dark tip), `buildBirdEyeGeometry` (dark glossy icosahedron), `buildBirdFeetGeometry` (two tucked foot pads + three 4-sided talons each, golden → dark claws), `buildBirdTailGeometry` (rump blob + seven fanned banded feathers + five coverts), `buildBirdWingInnerGeometry/OuterGeometry/Geometry(side)` (4-span cambered panels, shoulder/elbow blobs, 7 golden-buff secondaries, 6+5 coverts, 6 dark splayed primaries, 5 primary coverts, 3 alula feathers; right wing mirrors x exactly). All are deterministic, non-indexed, unit-normal, vertex-coloured; total **1,980 triangles** (budget 3,000).
- `getBirdAssets()` caches all geometries (including split inner/outer wing halves) and three materials; `createBird()` builds `root` (`LivingPlanetBird`) with `body`, `headPivot` (head, beak, eyeL/R), `feet`, `tailPivot`→`tail`, `wingL/R` = `{pivot, elbow, inner, outer}` (pivot x ±0.105, elbow x ±0.40). `update({phase, flapPower, tuck, brake, bank, pitch, headYaw?, tailYaw?})`: asymmetric flap beat (up 0.62 rad / down 0.38 rad, hidden by tuck), glide dihedral 0.10 rad, lagged wrist `−0.28·cos(phase−0.25)·flapPower`, sweep 0.03–1.08 rad, tuck wrist fold + tail narrowing (scale.x −0.38), brake tail fan (+0.22) and dihedral, head counter-bank (−0.25·bank) and counter-pitch, subtle body bob. `dispose()` detaches/hides without disposing shared cached geometry.
- `game.mjs` applies physics `orientation.quaternion` to the rig root, places it at `physics.position − origin`, and drives `update()` from telemetry + raw bank input.

### Chase camera, streaming and crash flow (`game.mjs`)

- Entering Bird (`setMode('bird')` → `enterBirdMode()`; Bird button) spawns from Explore's `normal`/yaw heading or God view's sub-camera `orbitDirection()` + north tangent. `safeSpawnInfo()` samples a 320 m six-point ring and lifts the launch to 170 m AGL above the tallest nearby surface; speed 26 m/s. Panel, legend, brush cursor and survey pad hide; `#bird-pad` appears on narrow layouts; ground mode reads `Bird`; body class `bird-mode` activates flight HUD/help.
- Chase offsets are smoothed **relative to the bird** (no speed stretching): base distance `camDistance` (4.25 m default, wheel/± 2.6–12 m) × aspect fit `clamp(1.65/aspect, 1, 2.7)` × speed stretch up to +28%; rise 0.30·dist above, lateral offset −0.17·dist (3/4 rear view); look target ahead `1.9 + 0.075·speed` m and +0.62 m up. Camera roll = 0.42·bank. FOV = `52 + clamp((speed−18)·0.45, 0, 16) + 3·tuck`. Offsets lerp at rates 9/13 s⁻¹, up 7 s⁻¹, FOV 2.6 s⁻¹. Camera is clamped 1.8 m above sampled terrain/water. Chase eye becomes `worldEye`/`origin`; `terrain.update(worldEye, 'survey', origin, now)` gets survey local-height correction/fast selection. Sky uses camera AGL; atmosphere limb remains altitude-driven; bird rig is rendered at `position − origin`.
- Input: **W/↑** climb (`pitch +1`), **S/↓** dive (−1), **A/← D/→** bank (∓1), **Space/F** flap, **Shift** tuck, **X/B** air brake, drag steers (accumulates ±1 per ~83 px and springs back on release), wheel/± camera distance, **R** relaunch, **Esc** back to God view. Blur/visibility loss clears keys and mouse steering. Touch pad buttons dispatch the same key set; KeyR relaunches.
- Trees: `updateTrees` uses bird AGL as height (existing 1,300 m cutoff) and biases `treeFocusDirection()` up to 520 m ahead along `flightForward` using an angular offset `ahead/RADIUS`; terrain readiness gates requests as in survey. Above 1,300 m AGL vegetation hides.
- Impact: `handleBirdContact()` samples water (`water > h + 0.5`) and toasts `Splash!` / `Crash!` / `Touchdown! Re-launching in a safe glide…`, freezes physics for 1.35 s, then `relaunchBird(false)` resets the bird 170 m above the safe surface at current direction/flight tangent, speed 26, and shows `Back in the air — safe glide`. **R** calls `relaunchBird(true)` immediately (`Relaunched in a safe glide`). Returning to God view derives orbit lon/lat from the bird radial direction and altitude `max(9000, surface + max(600, AGL) + 12000)`; Explore derives `normal` and yaw/survey height from the bird. `replaceWorld` exits Bird to God view before rebuilding. Any physics exception pauses flight with a toast rather than throwing every frame.
- HUD updates every 80 ms: speed km/h, AGL m, vario ±m/s, heading 000–359, `flight-mode` (Gliding/Flapping/Tucked dive/Air brake/Stall/Impact), flap %, load-factor bar (0–160% mapped 0–100%), `data-lift` tier good/low/stall, stall banner when `stalled && !grounded && !crashed && !crashPending`.

**Sources:** `bird-flight.mjs`, `bird-assets.mjs`, `game.mjs` (`enterBirdMode`, `setMode`, `updateBirdSimulation`, `updateBirdCamera`, `updateFlightHud`, `updateTrees`, `relaunchBird`), `index.html`/`style.css`.

**Source:** `game.mjs` `basis`, `orbitDirection`, `setMode`, `updateCamera`, `treeFocusDirection`.

## 11. Picking and brush feedback

`getHit(e)` builds a ray from the pointer and camera, then:

1. Raycasts `terrain.visibleMeshes()` (active revision's visible meshes) first, updating their world matrices. If any hit exists, uses `hits[0].point + origin` normalized. Skirts are included in mesh raycasts.
2. Only if there is no mesh hit does it intersect the analytic sphere of radius `RADIUS` and return the nearest positive front hit normalized.

The base sphere no longer gates terrain picking (LP-06 fixed): elevated peaks and raised water surfaces beyond the base silhouette are pickable. Hidden/pending terrain is not pickable until swapped. The cursor ring samples 96 directions at `brushRadius/RADIUS`, follows `field.surface`, lifts by `max(12, orbitAlt×0.0008)`, disables depth test, and rebuilds geometry when shown/refreshed (every third frame while active). Pointer capture is attempted for drags; one global gesture; multi-touch authoring undefined.

**Source:** `game.mjs` `getHit`, `drawCursor`, pointer handlers.

## 12. Input contract

| Input | Effect |
|---|---|
| Left drag in God view | Paint selected tool with great-circle interpolation; release commits one undo step with dirty caps; Shift/Rotate switches to camera drag |
| Right/middle drag | Rotate orbit camera; in survey, look |
| Shift-left drag | Rotate orbit camera |
| Rotate / pan button | Toggle left-drag orbit rotation |
| Alt-left click in God view | Pick point via terrain-first raycast and enter survey there |
| Explore / God view / Bird buttons | Enter survey at current orbit direction / return to orbit / launch the bird from current view |
| In Bird: drag | Steer bank (horizontal) and climb/dive (vertical), springing back on release |
| Wheel, +, − | Exponential zoom change (orbit altitude or survey height) |
| WASD / arrows in survey | Tangent movement |
| W/S/A/D or arrows in Bird | Climb / dive / bank left / bank right (held) |
| Space (or F) in Bird | Flap: thrust + raises commanded flight path to level |
| Shift in Bird | Tuck wings: lower drag/area, steepens dive |
| X (or B) in Bird | Air brake: increased drag/area, lowers speed |
| R in Bird | Relaunch immediately at 170 m AGL, 26 m/s |
| Esc in Bird | Return to God view, restoring panel/input ownership |
| Q / E in survey | Descend / ascend |
| Shift in survey | 5× speed |
| Ctrl/Cmd+S | Save local slot (even while inputs focused) |
| Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | Undo / redo (ignored in focused inputs) |
| On-screen pad | Survey pad mirrors W/A/S/D/E/Q; Bird pad buttons drive climb/dive/left/right/flap/tuck/brake/reset on narrow layouts |

Generator controls (Seed, Random, Land %, Style, Generate, Blank ocean) are documented in [07-CONTROLS-AND-USER-FLOWS.md](07-CONTROLS-AND-USER-FLOWS.md). Keyboard input is ignored while INPUT/TEXTAREA/SELECT has focus except Ctrl/Cmd+S. Window blur / tab hide clears keys, mouse steering and active gestures. Bird key handling runs before survey key handling; Ctrl/Cmd/Alt combos are not intercepted.

## 13. Performance and correctness notes for continuation

1. Terrain meshing and tree-patch evaluation now run in workers; generator-2 world baking (`generateWorld`) still runs synchronously on the main thread behind the loading overlay.
2. The analytic normal pass triples field sampling per tile vertex (one position + two normal samples) and gen2 adds `treeDensity` + detail `fbm` per vertex while the fragment shader evaluates biome weights per pixel. These are unbenchmarked on real GPUs; software WebGL QA timings are not a hardware benchmark.
3. The deterministic plan removes readiness-dependent selection churn; `MAX_CACHE = 700` is sized above the plan bound (≤558 entries) plus transient work, while required/visible/root entries remain protected from eviction. Retain the `resolved`/`pending` diagnostics when tuning budgets or tile resolution.
4. Replace discrete parent→child and tree-pop transitions only after measuring; add colliders and cross-LOD seam validation before a walking avatar.
5. Context loss still shows a toast and requires refresh; no automatic WebGL resource restoration.
6. **Bird mode QA timing:** dense-forest SwiftShader frames can drop near 1 fps; because tick clamps simulation `dt` to 0.05 s, flight then runs in slow motion relative to wall time. Playthrough runs bird physics over a blank ocean (fast) and browser checks wait on telemetry predicates, not fixed delays. Chase camera adds ~2 `field` samples/frame (physics surface + camera clearance) plus 80 ms HUD DOM writes; the raptor is ~1,980 shared-geometry triangles in 3 materials with no per-frame allocations of geometry or materials.
