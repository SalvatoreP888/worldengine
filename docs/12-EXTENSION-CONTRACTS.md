# 12 — Engineering contracts for extensions

These rules describe the implemented world-generation-v2 contracts that future work must preserve, plus constraints for new systems. Where something is still future work it is marked as such.

## 1. Canonical geography and coordinate contract

- One world definition (`world.mjs` + `compileWorld` + `field`) serves all views, workers, camera modes, picking, future colliders, and vegetation. Rendering objects are disposable consumers.
- Keep metres, planet-centred direction `[x,y,z]`, `RADIUS = 100000`, and `P = d × (RADIUS + height)`. `world.radius` must stay exactly `100000` unless the user approves a new radius contract (which would affect grid density, brush footprint, tree lattice, saves, and tests).
- Distinguish `h` (terrain bed), `water` (water surface level, generator 2), `surface = max(h, water)`, `sea`, and clearance. `field()` is a pure function of compiled world and direction; it must never read camera state, clocks, DOM, or renderer objects.
- A single radial heightfield plus water surface cannot represent caves or overhangs; those need separate geometry/data.

**Source:** `core.mjs`, `world.mjs`, `gen2.mjs`, `grid.mjs`, `v1.mjs`.

## 2. Generators, versions, and compatibility

Three version numbers are independent:

1. **Save format `version`** (`world.mjs` `VERSION = 2`): container shape. The app always writes 2; `validateWorld` accepts 1 and canonicalises it to 2.
2. **`generator`** (`GENERATOR = 2`): recipe identity. `1` = locked legacy evaluator in `v1.mjs`; `2` = baked grid + gen2 detail/climate/trees.
3. **App version** (`package.json`, currently `0.5.0`): release identity.

Rules:

- **Do not modify `v1.mjs` semantics.** `tests/v1-golden.test.mjs` + `v1-golden.json` compare exact field, colour, and tree output. Existing v1 world exports evaluate identically through generator 1.
- **Generator 2 worlds store only the coarse grid.** Generated geography is pinned by the encoded `grid` in the save, but sampled detail, stroke interpretation, climate weights, colours, and tree placement still come from code. Changing any of those formulas alters existing generator-2 saves even though their grid is unchanged. Such a change requires a new generator number/evaluator (or explicit stored semantics) and migration/compatibility tests.
- **Grid recipe changes** affect newly generated worlds (and any test fixtures regenerated), not old saves with a baked grid. Changing `grid.mjs` topology/sampling/encoding semantics does affect old saves (the grid format is part of the container contract; `n` 16–192, `u16q`, scale 0.25, offset −4200, water code 65535).
- **Imported directions** pass through `normalizeDirection`: unit vectors (within 1e-9) stay bit-identical; other accepted lengths in `[0.9, 1.1]` are normalized. Preserve this when extending stroke schemas.
- **Settings** (`landFraction` 0.05–0.9, `style` in `continents`/`archipelago`/`highlands`) are required on every v2 record, normalized and stripped to those two fields; generator 1 stores defaults and ignores them.
- **Unknown fields** are dropped by `validateWorld`; new save fields need a deliberate version/migration decision and schema update.
- Never silently reinterpret an existing world; bump generator/format and keep the old evaluator available behind dispatch.

## 3. Grid topology and sampling contract

- **Addressing:** `S = n + 1`; vertex `face·S² + j·S + i`; `u = −1 + 2i/n`, `v = −1 + 2j/n`; direction `faceDirection(face,u,v)`. `n` integer 16–192 (default 128, UI always 128).
- **Shared physical vertices:** cube-edge/corner duplicates are synchronised after every height/water mutation via `syncDuplicateVertices(n, ...arrays)` using a 1e-7 direction key. Any new grid pass that changes `elev`/`water` must sync duplicates before sampling or encoding so seams stay continuous.
- **Neighbour operations:** use `buildNeighbors(n)` 8-neighbour table (fixed offset order, folded across faces, corner duplicate slots filled with distinct unused face copies). Tests assert symmetry and distinct slots.
- **Sampling:** `sampleGrid(grid, d)` bilinear on dominant face. `elev` bilinear from corners; `water` is `NO_WATER` if no weighted corner is wet, otherwise weighted average where wet corners contribute stored water level and dry corners contribute their own terrain elevation. This preserves smooth shore level sets; new consumers (e.g. physics, rivers) should use `field`/`sampleGrid` rather than raw cell values.
- **Encoding:** little-endian uint16 codes, `value = code × 0.25 − 4200`; elevation code 65535 invalid; water code 65535 = no water; buffers `12·(n+1)²` bytes each, base64. `decodeGrid` validates shape/encoding/n and throws `Invalid terrain grid.`
- **Grid resolution is a design limit:** at n=128 nominal cell width is `2×RADIUS/128 = 1562.5 m`; rivers/lakes smaller than grid cells cannot be represented, and the generated hydrology is static (baked). Paint cannot create new rivers/lakes (only covering/exposing baked water via height relative to `wetLevel`).

## 4. Gen2 evaluation and colour contract

- `fieldV2(compiled, d)` order: grid/blank base → detail with inland-water damping → strokes near `d` in original order → height clamp `[-4200, 6200]` → inland water presence (`h < wetLevel − 0.03`) → `water = max(sea, inlandWater)` → climate → biome classification → biome override gate (`h > sea + 28`, not ocean/lake). Do not reorder.
- Returned generator-2 sample has 7 keys `{ h, surface, biome, temperature, moisture, rough, water }`; generator-1 sample has exactly the legacy 6 keys. Changing sample shape for generator 1 breaks golden tests and consumers.
- **Spatial stroke index** (4×4 buckets per face = 96) registers every stroke whose cap intersects a bucket (centre distance ≤ stroke angular radius + bucket angular radius) in original save order. Lookup returns the bucket for `d`; iteration must preserve save order and equal naive scanning exactly. Tests compare indexed vs naive; keep that property if buckets change.
- **Biome tools:** single threshold `a > 0.05` (`BIOME_THRESHOLD`); later eligible dabs replace earlier; override applied only above `sea + 28` and not ocean/lake. Generator 1 preserves the old `a > 0.20` / `weight > 0.22` behavior intentionally.
- **Continuous weights** (`landWeights(temperature, moisture)`) are shared by biome classification and colour blending. Any change to them changes both CPU `terrainColorV2` and GPU shader (`terrain-material.mjs`) and is a generator change.
- **Palette:** `PALETTE` in `gen2.mjs` is the single source; the shader embeds its linear RGB values at module load. If a colour is changed, update tests/expectations and bump generator semantics as needed.

## 5. Shader attributes and terrain material contract

- `buildTileData(compiled, tile)` returns `{ positions, colors, indices, normals }` plus, for generator 2 only, seven per-vertex float arrays: `aH`, `aWater`, `aTemp`, `aMoist`, `aDensity`, `aDetail`, `aSlope` (all length 1217, including skirt copies). Attributes are all-or-none; the manager rejects partial sets. Vertex layout/counts are fixed: `TILE_N = 32` → 33×33 = 1089 top samples + 128 skirt vertices = **1217 vertices**; **6912 indices** (2048 top triangles + 128 skirt triangles). `positions`/`colors`/`normals` have 1217×3 = 3651 floats.
- `createGen2Material(sea)` must keep using canonical Three.js include tokens (`#include <common>`, `#include <begin_vertex>`, `#include <color_fragment>`), throw if missing, set `uSea`, keep palette constants in sync with `gen2.mjs`, and return a material owned/disposed by its revision. Changing the shader colour math must mirror `terrainColorV2` (CPU reference/tests).
- Generator 1 keeps the shared vertex-colour material (`vertexColors: true`) and legacy `terrainColor` values; geometry still includes `color` for compatibility. A caller-supplied `material` overrides both.
- Analytic normals are part of the tile payload (`normal` attribute length 1217 for top+skirt). Payloads without normals may fall back to `computeVertexNormals` for compatibility, but workers/fallback always send analytic normals.
- Skirt colour stays 0.8× perimeter; skirt normals/attributes copy the perimeter vertex. Winding must stay outward (tests check top triangles on all six faces and skirt depth/direction).

## 6. Worker job and revision rules

- **Revisions are monotonic integers** owned by `TerrainManager` (`revisionSequence`). Every `world`, `build`, `trees`, `tile`, `trees` result and `error` message carries the revision (and job/patch `id` for builds/trees).
- **Worker creation:** default workers load `terrain.worker.mjs` via module URL; when `globalThis.__LP_WORKER_SOURCE__` is set (standalone builder), a Blob URL module worker is created from that string instead. Keep this hook working if worker imports change.
- **Worker `world` message** carries a structured-clone-friendly serializable world (no `_` derived keys, no functions, strokes reduced to `{tool,d,r,s}`). Worker compiles its own copy via `compileWorld` and keeps only the newest revision's compiled world; older `world` messages are ignored. `build`/`trees` for revisions older than current are ignored silently; requests for unknown/newer revisions return an `error` message.
- **Main-thread checks:** responses are accepted only from a slot that is `busy` with a matching job kind, matching `revision` and `id`; tile payloads are length/type validated (`positions 3651`, `colors 3651`, `indices 6912`, optional `normals 3651`, gen2 attrs all six of length 1217) and descriptor-matched (`f,l,x,y,center` tolerance 1e-3, `width` relative tolerance). Malformed results or worker errors fail that worker and requeue its job on main.
- **Cancellation is by revision + required-set pruning:** queued/main entries not in the current required set are deleted during selection; in-flight worker jobs cannot be interrupted but their results are discarded if stale. Bound queues and keep coarse-first/nearest ordering.
- **Transfer buffers deliberately:** tile position/color/index/normal/attribute arrays are transferred, not copied. Tree payloads are plain arrays of `{d,h,size,shade,kind}` where `kind` is `fir`, `pine` or `broadleaf` (generator 1 defaults to `fir`; legacy `conifer` is normalised to `fir`); ground-prop payloads are arrays of `{d,h,size,shade}` for rocks and bushes.
- **Tree jobs use idle capacity only:** `_dispatch` sends tile jobs first, `_dispatchTreeJobs` uses remaining idle slots. Tree promises resolve `{ revision, trees, rocks, bushes }` or null payloads when superseded/dead/disposed; `setWorld` resolves all outstanding tree requests with null payloads. If no workers exist/fail, tree patches run on main via `setTimeout(0)` with the same pure `buildTreePatchData`.
- **New job types** must follow this protocol: revision-tagged request, worker-side stale guard, main-side job/revision/id check, bounded fallback, no unbounded queue.

## 7. Dirty caps, terrain swap, and material lifecycle

- **Dirty caps:** `setWorld(compiled, { dirtyCaps })` where `dirtyCaps` is `null`/omitted for a full rebuild or a non-empty array of `{ d:[x,y,z], r:metres }` for local reuse. A tile is reused only if `tilesIntersectCaps(tile, caps)` is false and it is ready+geometry on active. Reused entries share the exact `BufferGeometry` with the previous revision; pruning must not dispose geometry still referenced by the other revision; swap keeps carried geometries. Any edit whose influence exceeds its dab caps must pass `dirtyCaps: null`.
- **Swap rule:** active revision stays visible until pending has all six roots ready and (if active exists) its latest request-driven selection is `resolved` (every plan node ready). Pending is never made visible partially. On swap, old meshes are removed and non-shared geometries and owned materials disposed, new selection shown from ready tiles only, `resolved` reset false, `onSwap(revision)` fired. Do not surface pending tiles early or dispose active geometry on `setWorld`.
- **Materials:** legacy material shared; generator-2 material created per pending revision with `sea` baked in, owned/disposed on swap/discard/dispose. A caller-supplied `material` is never disposed by the manager.
- **`stats` contract:** `{ visible, cache, pending, resolved, workers, revision, fallback, queued, inFlight }`; `pending === 0 && resolved === true` is the "terrain settled" signal used by tree requests and browser QA. Keep the meanings stable.
- **Fallback contract:** if workers are unavailable/fail, build on the main thread with the same `buildTileData`/geometry path, bounded (≤2 tiles or ~6 ms after first per update), preserving the pending→active swap. Never silently show blank terrain because a worker failed.

## 8. Editing transactions

- Pointer gestures are transactions: dabs accumulate in the gesture, `addDab` interpolates along the great circle with step `0.21×r/RADIUS`, capped at 1,600 total dabs. Commit on pointer release calls `replaceWorld` once with `dirtyCaps` derived from the gesture dabs; cancel discards. One gesture = one undo snapshot.
- Undo/redo snapshots are full canonical worlds (`structuredClone`, max 35, redo cleared on new action). They now include the encoded grid; keep memory cost in mind for future snapshot compression/copy-on-write.
- World replacement (`replaceWorld`) is the single path for paint, Generate, Random, Blank ocean, sea-level change, import, undo/redo: compile once, clear/hide trees until swap, `terrain.setWorld`, sync UI, mark unsaved. Do not mutate `compiled` in place.
- Regeneration preserves name and sea level for Generate; Blank ocean preserves name/seed/settings but resets sea to 0. UI Land/Style/Seed edits do not alter the world until an explicit action. Name edits are direct with no undo.
- Edits that change drainage/sea level have broad effects (sea-relative classification, colours, tree eligibility, water coverage); they use full rebuilds and must not pretend to be local via dirty caps.

## 9. Save transactions and recovery

- **Authoritative state only:** save canonical v2 `world` (no Three.js objects, no compiled fields, no `_grid`, no undo history). Derived meshes/trees are disposable and reproducible from the world.
- **Validation at the boundary:** `validateWorld` is mandatory for every import/restore path (file size limit 2,500,000 bytes is enforced by the browser handler, not the pure validator). It rejects wrong version/radius/seed/sea/generated/strokes/settings/generator/grid with `Unsupported or damaged planet file.` or `Invalid terrain stroke.` and normalizes name/directions/settings.
- **Startup restore:** read `living-planet-world-v2`, else `living-planet-world-v1`; on failure copy raw text to `<key>-backup` (best effort) and boot a fresh v2 blank world with a visible boot toast. Never silently overwrite the unreadable original without a backup attempt. A future backup-restore UI must read those keys without deleting them unexpectedly.
- **Save/export:** Save writes only the v2 key and surfaces storage failure with export guidance. Export writes pretty JSON and confirms only initiation. Import is undoable and not auto-saved.
- **Known gaps to address deliberately:** single slot, no autosave/multi-tab conflict handling, no backup rotation, no restore UI, grid decode error during compile can escape the import toast (e.g. elevation code 65535), undo snapshots duplicate grid strings. Fixing these requires new tests and explicit format decisions.
- Player camera/mode, **bird flight state**, bookmarks, sun/time, and undo history are not persisted; adding any of them is a new format/migration decision. v0.5.0 flight is intentionally ephemeral so old saves stay valid.

## 10. Rendering, LOD, and future traversal/physics

- Keep persistent world cells/tiles/patches separate from view-dependent meshes; a render patch can split/disappear without changing world edits or tree identity (`id = face:x:y`).
- Selection is a **deterministic ideal quadtree plan** from camera + world (`_buildPlan`): split candidates pass the horizon/angular gate and `width/actualDist > SPLIT_THRESHOLD (0.26)`; the highest-score leaf splits first (`+3` leaves) while leaves stay ≤ `MAX_VISIBLE = 420`; plan nodes are all queued/required; `MAX_CACHE = 700` leaves headroom above the ≤558-node plan. Do not make the plan depend on which tiles are ready (that caused churn). Parent stays visible until all four children are ready; skirts hide some gaps but are not crack-free stitching, geomorphing, or shared-normal proof. Measure before changing these limits.
- Trees: fixed 16,384² per-face lattice, level-10 patches of 16×16, 1,300 m clearance cutoff, nearest 200 patches, up to 16 worker requests per 140 ms update once settled. New vegetation types or persistent individual tree edits need their own saved representation and identity contract.
- **Bird mode contract (implemented in v0.5.0):** `bird-flight.mjs` is pure and deterministic in planet-centred metres; `surface(dir)` returns surface elevation above `RADIUS` (game passes `field(compiled, dir).surface` plus `seaLevel: world.sea`); step inputs `{pitch, bank, flap, tuck, brake}` are clamped; invalid input/order throws and leaves state untouched. Orientation basis is local `+X left, +Y dorsal, +Z forward` with a Three.js-compatible quaternion; render placement is `position − origin`. `bird-assets.mjs` owns the procedural rig (`getBirdAssets`, `createBird`); its geometries/materials are cached and shared across instances. `game.mjs` treats `birdTelemetry` as view-only between steps and never writes flight state into `world`. `terrain.update` receives `'survey'` in Bird mode (never `'bird'`); tree height/focus use bird AGL and a radians-offset look-ahead. For future landing/animal controllers: define radial up/gravity and tangent frames explicitly, transport orientation across poles (LP-10), and add colliders/landing-readiness using canonical terrain (plus `stats.resolved`/`onSwap`). A body above `field` is not automatically above the coarse visible triangles.
- Keep simulation step clamped separately from real frame-time measurement. If adding fixed-step physics, cap catch-up and interpolate presentation; document local-origin consequences.
- `window.planetDebug` is the supported diagnostic surface (`getWorld`, `sample`, `stats`, where `stats().bird` exposes serializable flight telemetry); keep it serializable and free of game-rule shortcuts (no edit/camera setters).

## 11. Simulation scope

- The current product is a paint/generate/explore/save sandbox. Do not silently add survival, economies, combat, or full ecology. If ecology/weather is added, define active-nearby vs coarse-distant state, saved seed/timestamps, and synchronization; avoid making save identity depend on frame timing or worker completion order.
- Hydrology is generation-time baked, not simulated at runtime. Dynamic rivers/lakes from paint require a new design and generator/format revision.

## 12. Evidence before release claims

- CPU tests establish mathematical/encoding/serialization invariants and pure tile layout. Browser tests (headless Chrome) establish module loading, WebGL rendering, DOM input, storage, downloads/uploads, and worker usage in that browser. Benchmarks on named hardware are still required for performance claims; SwiftShader QA is not a hardware benchmark.
- Keep evidence categories separate in every release report: code inspection vs unit tests vs browser automation vs user manual play vs measured performance.
