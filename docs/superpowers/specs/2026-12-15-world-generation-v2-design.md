# World Generation v2 — design and interface contract

**Date:** 2026-12-15
**Status:** Approved direction (user asked for all three improvement plans: Control & correctness, Richer geography, Living terrain engine). **Historical contract:** implementation follow-ups tuned several details (procedural terrain detail is 32×32 quads per tile, split threshold 0.26, visible/cache caps 420/700, plan-based selection, per-fragment colour material, worker tree patches, tuned climate constants, smooth water reconstruction without a hard `water − 0.4` clamp, tiny-lake pruning). `docs/03`, `docs/04`, `docs/05`, `docs/06` and the source code are authoritative for what is implemented.

## Goals

1. Preserve every v1 world pixel-for-pixel and keep the 100 km radius, deterministic field, tiny saves and existing controls.
2. Make generated worlds controllable and varied: exact seed entry, land-amount target, three terrain styles, balanced oceans and continents.
3. Richer geography: domain-warped coastlines, clustered mountain belts, climate belts with rain shadow, six blended land biomes, lakes and rivers on a baked global grid, forest colour that matches real tree density.
4. Correct paint rules in the new generator: one biome threshold, Land/Ocean targets relative to sea level, stroke interpolation while dragging, imported directions normalized.
5. Living terrain engine: baked global elevation + water grid with erosion and flow accumulation stored in the save; spatial stroke index; background tile meshing in workers; old terrain stays visible until the new world revision is ready; dirty-region reuse; unclamped FPS counter; terrain picking first.

## Non-goals

- No engine migration, TypeScript, bundler, or physics engine.
- No changing `project/src/v1.mjs` semantics (it is the locked legacy evaluator).
- No persistent individual tree edits or dynamic rivers from painted strokes (rivers/lakes come from the baked generated grid).

## World record (format version 2)

```json
{
  "version": 2,
  "generator": 1,
  "radius": 100000,
  "name": "Untitled world",
  "seed": 13428,
  "generated": false,
  "sea": 0,
  "settings": { "landFraction": 0.38, "style": "continents" },
  "grid": null,
  "strokes": []
}
```

- `version` is now `2` for all saves written by the app. `validateWorld` accepts v1 files (no `generator`/`settings`/`grid`) and returns the canonical v2 record with `generator: 1` (legacy recipe, ignored `settings`, `grid: null`).
- `generator`: `1` = preserved v1 recipe (`src/v1.mjs`), `2` = new grid recipe.
- `grid` (generator 2, `generated: true` only): `{ n, encoding: "u16q", scale: 0.25, offset: -4200, elevation: "<base64>", water: "<base64>" }`. `u16q` = little-endian Uint16 codes, value = code*scale + offset; water code 65535 means no inland water. Each buffer is `6*(n+1)^2` codes. `n` is an integer 16..192; default 128.
- `settings`: `{ landFraction: 0.38 (0.05..0.9), style: "continents" | "archipelago" | "highlands" }`. Unknown fields dropped.
- v1 stroke direction normalisation: when a validated direction length differs from 1 by more than 1e-9 it is normalized; already-unit vectors are kept bit-identical. Applies to both formats (fixes LP-09).
- All v2 records contain `settings` and `grid` (null when unused). Unknown top-level fields dropped.
- Export writes v2. Legacy v1 files still import and evaluate through generator 1 identically.

## Module map (project/src/)

| File | Owner | Responsibility |
|---|---|---|
| `core.mjs` | lead | constants, clamp/mix/smooth/unit/dot, hash/noise/fbm, faceDirection/faceUV/tileBounds, faceIndex, base64 helpers |
| `v1.mjs` | lead (locked) | exact original generator/evaluator: legacyField, legacyTerrainColor, legacyTreeAt, legacyCompile |
| `grid.mjs` | grid agent | cube-face grid addressing, neighbour table, raw gen2 terrain recipe, land calibration, thermal erosion, priority-flood + flow accumulation + stream-power carving, lakes/rivers, quantized encode/decode, bilinear sampling |
| `gen2.mjs` | lead | gen2 field evaluation (grid + detail + indexed strokes + climate + biomes + water), blended terrain colours, gen2 trees, forest density |
| `world.mjs` | lead | public facade: constants, newWorld, generateWorld, makeStroke, compileWorld (grid decode + stroke spatial index), field, terrainColor, treeAt, validateWorld, exports |
| `terrain-core.mjs` | terrain agent | pure tile geometry arrays (20×20 grid + skirts) shared by worker, fallback and tests |
| `terrain.worker.mjs` | terrain agent | module worker: compile world revision, build tile buffers, transfer them |
| `terrain.mjs` | terrain agent | TerrainManager: quadtree selection, worker pool, revision swap keeping old terrain visible, dirty-cap cache reuse, camera-relative placement, stats |
| `game.mjs` | shell agent | scene, cameras, input, editing, trees, saves, UI wiring, using TerrainManager + world facade |
| `index.html`, `style.css` | shell agent | UI including new generator controls |

Docs, schema, examples, handoff metadata and browser QA tooling are updated after integration.

## Public world API (stable contract for other agents)

From `project/src/world.mjs`:

- Constants: `RADIUS = 100000`, `VERSION = 2`, `GENERATOR = 2`, `TAU`, `TOOLS`, `BIOMES = ['forest','grass','desert','snow','tundra','savanna']`, `STYLES = ['continents','archipelago','highlands']`, `DEFAULT_SETTINGS = { landFraction: 0.38, style: 'continents' }`.
- Math/noise: `clamp, mix, smooth, unit, dot, hash, noise, fbm, faceDirection, faceUV, tileBounds` — same signatures/behaviour as v0.1.
- `newWorld(seed = 13428, generated = false, options = {})` — options `{ generator = GENERATOR, settings, gridN, name }`. Returns a canonical v2 world. With `generated: true` and `generator: 2` it bakes a grid synchronously via `generateWorld` (options passed through). Legacy callers can pass `{ generator: 1 }`.
- `generateWorld(seed, settings = {}, options = {})` — bakes grid (options `{ gridN = 128, name = 'Untitled world' }`) and returns `{version:2, generator:2, radius, name, seed, generated:true, sea:0, settings:{...DEFAULT_SETTINGS,...settings}, grid, strokes:[]}`.
- `makeStroke(tool, direction, radius, strength)` — unchanged (normalizes direction, clamps radius 300..55000 and strength 0.05..1).
- `compileWorld(world)` — returns a derived compiled copy, never mutates input. v1: `{...world, strokes with edge}` (plus dispatch marker). v2: adds decoded grid (`_grid`), stroke spatial index (`_strokeBuckets`). Safe to call repeatedly.
- `field(compiled, d)` — unit direction. v1 returns exactly the old `{h, surface, biome, temperature, moisture, rough}`. v2 returns `{h, surface, biome, temperature, moisture, rough, water}` where `water` = visible water level (`>= sea`, and `> h` for lakes/rivers). `surface = max(h, sea, inlandWater)`. v2 water biomes: `'ocean'` (below sea) and `'lake'` (inland water); land biomes: `shore`, `snow`, `tundra`, `desert`, `savanna`, `forest`, `grass`.
- `terrainColor(sample, compiled, d)` — linear RGB `[r,g,b]`.
- `treeAt(compiled, face, x, y, grid = 16384)` — gen2 accepted trees require forest biome, above sea + 35 m, no inland water, and `hash(...) <= 0.85 * treeDensity(seed, d)`. Returns `{id, d, h, size, shade}` or null. `id` remains `face:x:y`.
- `treeDensity(seed, d)` — 0..1 gen2 canopy density from low-frequency noise, used by both trees and forest colour.
- `validateWorld(input)` — accepts format 1 or 2; throws `Error('Unsupported or damaged planet file.')` or `Error('Invalid terrain stroke.')`; returns canonical v2 record.

## Gen2 evaluation rules

Base: bilinear sample of decoded grid (`elev`, `water`); blank ocean canvas (no grid): `-680 + fbm(d,15,seed+48,4)*100`.
Detail (added before strokes): mid-frequency hills `fbm(d,48,seed+707,3) * (5 + 26*mountain) * landFactor` + high-frequency `fbm(d,410,seed+608,3)*19*(0.35+0.65*landFactor)` + `fbm(d,3200,seed+718,2)*2.8`; `landFactor = smooth((elev+120)/900)`, `mountain = clamp(elev/3200,0,1)`, `rough` = the high-frequency part (weighted) as in v1.
Strokes (only those registered in the spatial bucket containing `d`, iterated in original order; equivalently all strokes in order):
- `land`: `h = mix(h, max(h, sea + 360 + rolling*420 + ridge*1250), a)` (rolling/ridge as v1, computed lazily only when a land stroke applies)
- `ocean`: `h = mix(h, min(h, sea - 420 + rolling*85), a)`
- `raise` / `lower`: `h += / -= a*850`
- biome tools: if `a > 0.05` set `override = tool`, `weight = a` (later eligible dab replaces earlier). Final override applied when `h > sea + 28`, not inland water, and `h >= sea` — single threshold only.
- `h` clamped to `[-4200, 6200]`.
Inland water: sampled grid water is present only if it exceeds the terrain; where present `h = min(h, water - 0.4)` before final clamp/classification (strokes that raise terrain above the water level remove water locally). `surface = max(h, sea, water)`. `water` field = `max(sea, inlandWater)` when `> h`, else `sea` (if h below sea) or water level.

Climate:
- `temperature = 1 - pow(abs(d.y),1.3)*0.95 - max(h - sea, 0)/6200 + fbm(d,4.5,seed+34,3)*0.14` (clamped 0..1).
- `moisture = 0.12 + fbm(d,3.4,seed+990,4)*0.9 + 0.30*cos(abs(d.y)*PI*2.5) - rainShadow` where `rainShadow = clamp((h - upwindElev)/1400, -0.18, 0.36)` sampled at upwind direction `unit(d - eastTangent*0.07)` using grid base (0 when no grid); `eastTangent = unit(cross((0,1,0), d))` fallback east=(1,0,0) near poles. (Final constants may be tuned by the lead; targets: land biome mix with snow caps on both poles, tundra bands, subtropical deserts and savannas, temperate/tropical forests, grass.)
- Continuous biome weights: land samples compute non-negative weights for snow/tundra/desert/savanna/forest/grass from smooth functions of temperature, moisture and warmth; `biome` = argmax; `terrainColor` blends palette colours with the same weights (plus existing rock/snow height overlay relative to sea level, detail shading). New palette colours: tundra and savanna; keep old palette hex values for existing keys.

## Grid recipe and hydrology (grid.mjs)

- Grid: 6 cube faces, `n` cells per edge, `S = n+1` vertices per edge, vertex index `face*S*S + j*S + i`, `u=-1+2i/n`, `v=-1+2j/n`, direction `faceDirection(face,u,v)`. Duplicated edge/corner vertices are synchronised after each pass so shared physical vertices are bit-identical across faces.
- Styles: `continents` (large warped landmasses, strong mountain belts), `archipelago` (higher frequency, smaller islands, more coast), `highlands` (fewer, taller, stronger ridges). Raw recipe uses domain-warped fbm continents, ridged noise gated by a low-frequency belt mask, and rolling hills; height amplitudes tuned so calibration produces good relief. After raw elevation, a weighted quantile shift (area weight `(1+u^2+v^2)^-1.5`) makes land share (`elev > 0`) equal `settings.landFraction`. Clamp to [-4200, 5600].
- Erosion: thermal erosion passes (8-neighbour, talus slope threshold, deterministic synchronous deltas), then 2 rounds of priority-flood depression filling (ocean cells `elev <= 0` are outlets) → steepest-descent flow on the filled surface → flow accumulation → stream-power carving of drainage channels, then a final flood for lake levels (where filled > carved elevation → lake water) and river water for cells with accumulation above a threshold. Output `{n, elevation: Float32Array, water: Float32Array}` with `NO_WATER = -99999` where no inland water.
- Encoding: little-endian Uint16 quantised (scale 0.25, offset -4200), water code 65535 = none; base64 strings. Decoding is O(cells), pure, deterministic.
- Sampling: bilinear on the dominant cube face; water uses a weighted average over corners that have water; returns `{elev, water}` with `water = NO_WATER` when no corner has water. Continuous across face edges/corners.
- Runtime target: default grid generation ≤ ~1.5 s on the local Node 24 machine.

## Terrain engine contract (terrain agent)

`terrain-core.mjs`:
- `TILE_N = 20`; `buildTileData(compiled, tile)` where `tile = {f,l,x,y,u,v,size,center:{x,y,z},width}` (same shape as original `tileDesc`) returns `{positions: Float32Array, colors: Float32Array, indices: Uint32Array}` using the exact original vertex/skirt layout: 21×21 samples, 20×20×2 triangles, 80 skirt vertices with depth `clamp(width*0.055, 1, 350)` and 0.8× colours, local coordinates `d*(RADIUS+surface) - tileCenter` (tileCenter = faceDirection(face,u+size/2,v+size/2)*RADIUS). Same winding as original.
- `worker`: module worker (`new Worker(new URL('./terrain.worker.mjs', import.meta.url), {type:'module'})`). Receives `{type:'world', revision, world}` (serializable canonical v2 record; compiles once with `compileWorld`), `{type:'build', revision, id, f,l,x,y,u,v,size,center,width}`; returns `{type:'tile', revision, id, positions, colors, indices, center}` transferring buffers, ignores stale revisions. Reports errors as messages.
- `TerrainManager({ group, workerCount = clamp(hardwareConcurrency-1, 1, 4) })`:
  - `setWorld(compiled, { dirtyCaps } = {})`: new revision. If `dirtyCaps` is null/omitted → full rebuild. If an array of `{d, r}` (changed brush dabs) → only tiles whose conservative spherical bounds intersect a cap are rebuilt; other cached tiles stay valid. Never clears active visible meshes on call; builds into pending revision. Old active revision stays visible and placed until pending revision has all six roots ready (and covers the dirty area); then swaps atomically. If workers are unavailable or fail, falls back to time-budgeted main-thread building (uses `buildTileData` + `compiled`) without breaking the swap rule.
  - `update(eye, mode, origin, now)`: runs selection at most every ~180 ms or when dirty, requests tiles from workers, uploads ready tiles to Three.js `BufferGeometry`/`Mesh` (MeshStandardMaterial vertexColors, roughness .96, metalness 0), positions every active mesh `mesh.position = tileCenter - origin`; prunes cache above limit keeping visible/queued entries; disposes geometry on eviction.
  - `visibleMeshes()` returns active revision visible meshes for picking; `stats` getter returns `{visible, cache, pending, workers, revision, fallback}`.
  - `dispose()` terminates workers and frees GPU geometry.
- Tile selection: same visual logic as v0.1 (score = width/actualDistance > 0.39, horizon + angular gate, maxLevel 15, maxVisible 300, maxCache 420) but request-driven through workers; ensure roots are built first. Never blocks the main thread on synchronous builds when workers are available.
- `tests/terrain.test.mjs`: test `buildTileData` layout/winding/vertex counts/local-origin convention and dirty-cap intersection bounds on pure helpers.

## Game shell contract (shell agent)

New DOM IDs (in addition to all existing IDs):
- `seed` — number input 0..4294967295 (gen controls)
- `random-seed` — button: generate with a fresh random seed
- `land` — range 10..80 step 1 (percent) with `land-out` output
- `style` — select with options `continents`, `archipelago`, `highlands`
Behaviour:
- Startup: load `living-planet-world-v2`, else migrate from `living-planet-world-v1`; failed restore keeps the raw text under a backup key and shows a toast instead of silent loss. Default blank world `newWorld()`.
- Generate (with valid `seed`) calls `generateWorld(Number(seed), {landFraction: land/100, style})` preserving name and sea; shows loading overlay one frame while baking, then `replaceWorld`. `random-seed` picks a random uint32, fills the input and generates. Blank ocean uses `newWorld(seed, false)` preserving name.
- Sync `seed`, `land`, `style` from the current world when it changes (load/import/undo/redo/generate/blank). `land`/`style` are generator settings; changing the slider alone does not regenerate.
- Paint strokes: interpolate along the pointer path on the sphere so fast drags do not leave gaps (great-circle interpolation between hits, dab spacing ≈ 0.21 × brushRadius / RADIUS; same 1600 dab cap). Commit on pointer up as one undo step.
- Picking: raycast active terrain meshes first; fall back to the analytic base sphere; never gate terrain hits on the base sphere.
- FPS readout uses unclamped frame interval (separate from clamped camera dt).
- `tile-stat` may include worker/queue stats; keep HUD compact.
- Save writes `living-planet-world-v2`; export/import accept up to 2,500,000 bytes; errors shown in toast.
- Use `TerrainManager` for all terrain meshes; keep trees in the shell using `treeAt(compiled, ...)`; clear/rebuild trees after the terrain manager swaps to a new revision (expose a revision/readiness check) or simply rebuild trees when `compiled` changes, clearing stale groups.
- Trees: preserve original instanced conifer approach, `treeAt` results, camera-distance limits; keep main-thread per-frame patch builds bounded (≤2–4 per update).

## Verification gates

- `npm test` in `project/`: all original invariants for v1 (via v1 fixtures) + v1 golden comparison (field, color, tree cells) + gen2 determinism, land target, water/river/lake presence, face seam continuity, save round-trip, stroke index equals naive, biome threshold, import normalization, grid encode/decode.
- Browser QA via headless Chrome (CDP script under `tools/browser/`): load page, generate seeded worlds, adjust land slider/styles, paint/undo/redo, survey flight, save/reload, export/import, no console errors, screenshots reviewed visually; no blank terrain frames during edits; check worker usage.
- Regenerated standalone prototype (`tools/build-standalone.mjs`) still builds and runs; examples updated; docs updated; handoff verification scripts pass.
