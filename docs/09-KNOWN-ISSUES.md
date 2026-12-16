# Known issues, limitations, and review priorities

## Read this before changing the project

This register tracks issues from the v0.1 audit against the **world generation v2 + bird flight (v0.5.0)** codebase and records what changed, what remains, and new limits. The v0.1 description applied to the original approved prototype; v2 keeps that experience as generator 1 while adding generator 2, baked hydrology, workers, and new saves.

Statements below reflect the current source in `project/src/` and the verification evidence recorded in `verification/VERIFICATION-REPORT.md`. Where a symptom was exercised only in the automated headless-Chrome harness (software WebGL), that environment is named; it is not a hardware benchmark.

### Evidence and priority labels

| Label | Meaning |
|---|---|
| **Confirmed code behavior** | Directly established by the current source; a visible symptom may still need hardware-browser review. |
| **Static risk / reproduce** | A credible failure path identified by inspection without a complete reproduction in this review. |
| **Scope limit** | Intentionally absent or incomplete functionality, not a regression. |
| **Verification gap** | Not yet measured or exercised in the required environment (e.g. real GPU hardware, manual play). |
| **P1** | Resolve or explicitly bound before the next dependable playable milestone. |
| **P2** | Important correction or refinement after the baseline can be reproduced. |
| **P3** | Follow-on polish or scope expansion. |

`Resolved` / `Improved` entries explain how the v2 code changed the behavior and what limits remain.

## Status overview

| ID | Priority | v0.1 finding | v2 status | Evidence |
|---|---|---|---|---|
| LP-01 | P1 | End-to-end WebGL quality/performance baseline missing | **Partially addressed** — automated headless-Chrome QA harness, 50-check playthrough and bird visual review exist; named hardware/manual baseline still missing (dense-forest Bird mode runs ~1 fps under SwiftShader) | Automated browser evidence (SwiftShader); verification gap remains |
| LP-02 | P1 | Edits replace entire terrain cache; possible empty-terrain frame | **Resolved/Changed** — pending→active revision swap keeps old terrain visible; dirty caps reuse unaffected cached tiles | Confirmed code behavior; QA zero blank frames (observed) |
| LP-03 | P1 | Field sampling is not triangle collision | **Remains** — Bird mode samples `field.surface` once per frame and snaps to 1.2 m clearance/impact, but there is no surface-triangle, tree or rigid-body collision | Scope limit; unit + browser tests cover sampled-surface contact only |
| LP-04 | P1 | Generation blocks main thread; budgets soft | **Improved, bounded limits remain** — terrain/tree workers, dirty reuse, stroke bucket index; world bake still synchronous, gen2 sampling heavier, limits soft | Confirmed code behavior; timing evidence limited to Node tests/SwiftShader |
| LP-05 | P1 | Single manual slot, silent restore failure, no backup | **Improved** — v2 key, v1 migration, `-backup` copy + visible toast; still single slot, no autosave/restore UI | Confirmed code behavior; QA checked corrupt save backup |
| LP-06 | P2 | Terrain picking gated by base sphere | **Fixed** — visible terrain meshes raycast first, base sphere only fallback | Confirmed code behavior |
| LP-07 | P2 | HUD FPS hides long frames | **Fixed** — unclamped frame interval (2 s cap) drives FPS; smoothed informational readout | Confirmed code behavior |
| LP-08 | P2 | Weak biome paint threshold quirk | **Fixed in generator 2** (single 0.05 threshold, later eligible dab wins); generator 1 preserved | Confirmed code behavior + unit test |
| LP-09 | P2 | Import accepts near-unit brush directions unnormalized | **Fixed** — `normalizeDirection` on import; unit vectors kept bit-identical; both formats | Confirmed code behavior + unit test |
| LP-10 | P2 | Polar heading continuity unproven | **Remains** | Static risk / reproduce |
| LP-11 | P2 | LOD/vegetation transitions coarse; seams/normals | **Improved** — analytic normals, gen2 per-fragment colour shader, density-matched forest colour, worker tree patches, view-biased tree focus in survey; abrupt LOD swap and tree pops remain | Confirmed code behavior; visual severity pending hardware review |
| LP-12 | P2 | Atmosphere jumps with mode/altitude | **Remains** | Confirmed code behavior; art judgment pending |
| LP-13 | P2 | Input/responsive/context-loss gaps | **Partially addressed** — stroke interpolation, terrain-first picking, mobile panel toggle + trees, Bird HUD/pad non-overlap and touch Flap verified automatically; context loss still manual refresh, pinch zoom absent, survey touch camera limited | Mixed confirmed/verification gap |
| LP-14 | P2 | Source and standalone HTML can diverge | **Changed** - builder bundles multi-module source + worker source; v0.5.0 CDN/offline HTML rebuilt (382,339 / 1,799,391 bytes) and smoke-checked (HTTP: 4 workers incl. offline bird flight; `file://`: main-thread fallback); edition-5 manifest refreshed | Maintenance risk; no full standalone playthrough yet |
| LP-15 | P2 | Grid resolution and static hydrology limits | **New scope limit** — n=128 ≈ 1.56 km cells bound rivers/lakes; paint cannot create hydrology | Scope limit |
| LP-16 | P2 | Bird flight scope limits | **New in v0.5.0** — procedural flying raptor only; flight-path trim is stability-augmented (not a full 6-DOF aerodynamic sim); no landing/perching, wind, thermals, ridge lift, flocking or saved pose; sample-based terrain/water contact; tree/triangle collision absent; SwiftShader dense-forest flight is not real-time | Scope limit; unit/browser evidence recorded; hardware performance unmeasured |

## LP-01 — Reproducible visual/performance baseline

**v0.1:** only nine CPU tests existed.

**v2 status — partially addressed.** `tools/browser/` provides a zero-dependency CDP harness (`smoke.mjs`) and `tools/qa/worldgen-playthrough.mjs` drives a real headless Chrome through boot, generation (seed 17/42/2026, styles, land 38/60/30, random seed), painting interpolation, undo/redo (buttons + Ctrl+Z/Ctrl+Shift+Z), sea level, forest survey flight/trees, save/reload, legacy v1 boot and import, v2 import/rejection, export download, corrupt-save backup, mobile layout, and console errors (39 checks; see verification report). Screenshots are saved under `QA_TMP_DIR\playthrough`.

**Remaining gap:** these runs use headless Chrome with **SwiftShader software WebGL**, 1280×800 and 390×780 viewports, on this development machine (Node 24.18.0). No named-GPU hardware run, frame-time distribution, memory/VRAM trace, manual human playthrough, or visual art review has been recorded. Frame rate in the automated screenshots is software-rendered and not a benchmark. Reproduce on target hardware before performance or release claims.

## LP-02 — Edits discarded every terrain mesh

**v0.1:** `replaceWorld()` called `resetTiles()`, disposing everything and leaving an empty interval until the next selection pass (180 ms + build time).

**v2 status — resolved via revision swap; behavior changed and bounded.**

- `game.mjs` `replaceWorld()` now calls `terrain.setWorld(compiled, { dirtyCaps })`. `TerrainManager` builds into a new pending revision and never clears or hides the active revision.
- Old active terrain remains visible until pending has all six roots ready (and its request-driven selection is resolved when active exists); then `_swap()` atomically removes old meshes and shows the new selection.
- Paint commits pass `dirtyCaps` derived from the gesture's dabs; every cached ready tile outside the affected spherical caps is carried into the pending revision sharing its `BufferGeometry`, so local edits rebuild only affected tiles.
- If workers fail or are unavailable, the same pending→active rule is used with bounded main-thread fallback builds (≤2 tiles or ~6 ms after the first per update).
- Trees are hidden (`treesPending`) during a revision swap and re-requested after swap, so vegetation does not mix revisions. That means forests briefly disappear while a new revision settles even though terrain does not.
- Full rebuilds still occur for non-paint changes: Generate, Random, Blank ocean, sea-level changes, import, undo/redo, boot. Generate shows the modal loading overlay for one painted frame then blocks during the synchronous bake, hiding the scene change behind the overlay.

**Evidence:** code behavior in `terrain.mjs`/`game.mjs`; playthrough RAF monitor recorded `zeroFrames: 0` over ~991 frames across zoom, paint, undo/redo, sea level, and generations (one observed run, software WebGL). The monitor samples `planetDebug.stats().tiles` once per animation frame; it is not a continuous GPU frame capture. **Reproduce** on hardware for visual confirmation and during rapid overlapping edits.

## LP-03 — Ground clearance is sampled, not physically resolved

**Status — remains (scope limit).** Survey places the camera at `RADIUS + field.surface + surveyHeight` with min 3 m clearance; the rendered surface is a finite triangle mesh at available LOD. There is no physics engine, triangle collision, swept movement, tree collision, or landing-readiness system. Coarse triangles can sit above/below the sampled field, and edits/LOD swaps can change camera height abruptly. The survey camera can pass through trees. Analytic normals improve shading continuity but not collision.

**Repair direction:** define the supported clearance/collision contract, share terrain samples with local collision meshes, require destination readiness (e.g. `stats.resolved`) before landing, and add a walking animal only after grounding is solved.

**Source:** `game.mjs` `updateCamera`; `terrain-core.mjs` `buildTileData`; `world.mjs` `field`.

## LP-04 — Streaming budgets and expensive operations

**v0.1:** everything ran on the main thread; nominal 10 ms budget checked after each indivisible tile build; every sample scanned all strokes; FPS clamped.

**v2 status — improved, bounded limits remain.**

Improvements:

- Terrain tiles (including analytic normals and gen2 colour attributes) are built in a module-worker pool (default `clamp(hardwareConcurrency−1, 1, 4)`, capped 16). Results are revision/id-checked and transferred.
- Tree patches are evaluated in the same workers on idle slots (`requestTreePatch`, up to 16 requests per 140 ms update once terrain is settled), with `setTimeout` main-thread fallback; no per-frame synchronous tree patch loop on the main thread.
- Paint edits reuse cached tiles outside dirty caps; stroke evaluation uses a 4×4-per-face spatial bucket index (exact, order-preserving), keeping 1,600-stroke sampling fast in Node tests (indexed compile and 500 samples well under test bounds).
- Selection prunes queued/main entries no longer required; stale worker results are discarded.
- Fallback builds are bounded to 2 tiles or ~6 ms after the first per `update`.

Remaining limits:

- **World generation is synchronous on the main thread.** `generateFromSeed` paints the loading overlay for one frame then calls `generateWorld` (grid bake + erosion/hydrology + base64) without yielding; UI is frozen for the duration. Node tests measured default n=128 generation around 0.3–0.4 s on this machine (test upper bound 5 s); browser timing on real hardware is unmeasured.
- **Gen2 field sampling is heavier:** each tile vertex calls `field` three times (position + two analytic-normal samples); gen2 adds `treeDensity` and an `fbm` detail per vertex, and the fragment shader evaluates biome weights per pixel. Worker count/throughput and GPU cost are unbenchmarked on hardware.
- **Selection is plan-based; cache is a target:** the deterministic ideal quadtree plan caps visible leaves at `MAX_VISIBLE = 420` and splits highest-score leaves first (`SPLIT_THRESHOLD = 0.26`), independent of tile readiness; all plan nodes are required and queue immediately. `MAX_CACHE = 700` gives headroom above the ≤558-node plan bound. Required/visible/root entries are still protected from pruning, so `MAX_CACHE` is a target rather than a strict allocation ceiling; when moving far, old non-required tiles are evicted and rebuilt on return (`pending` stays >0 until the new plan is ready, and tree requests wait for `resolved`). During development an earlier readiness-dependent selection loop caused close-range survey churn and starved trees; the plan-based rewrite fixed it in the observed playthrough (`trees` > 0; current 50/50-check run includes dense-forest Bird streaming).
- Brush cursor still samples 96 surface points and rebuilds geometry when active; HUD updates every 300 ms; worker result integration/geometry upload happens on the main thread.
- Tree patches/instanced meshes are created on the main thread from worker results (up to 16 patches per 140 ms update when settled).

**Repair direction:** measure worker/GPU costs on named hardware; move grid baking into a worker with progress/cancellation if the frozen bake is unacceptable; keep diagnostics (`stats.pending/resolved/workers/fallback/queued/inFlight`) and add real frame-time percentiles.

## LP-05 — Persistence is a prototype single-slot system

**v0.1:** one key `living-planet-world-v1`, manual save, silent fallback on corrupt data.

**v2 status — improved, still prototype scope.**

- Writes/reads `living-planet-world-v2`; startup falls back to reading `living-planet-world-v1` and migrates it to canonical v2 with `generator: 1`.
- On parse/validation failure, raw text is copied to `<read-key>-backup` (best effort) and the app boots a fresh v2 blank world with a toast shown after loading (`The saved world could not be read. A backup copy was kept.`). QA verified `living-planet-world-v2-backup` contains the corrupt text and that a fresh blank world boots.
- Corrupt v2 save does **not** fall back to an existing valid v1 save; there is no restore-from-backup UI, backup rotation, or automatic check that the backup was later used.
- Still one manual slot, no autosave, no multi-slot library, no multi-tab conflict handling, no save-on-unload. A later Save overwrites the main key (the backup key remains). Storage write failures show a toast asking for export instead.
- Schema/format: canonical v2 adds `generator`, `settings`, `grid`; generator 1/2 distinction fixes later algorithm changes for new saves, but generator-2 detail/climate/colour/tree code still affects existing grid saves (doc 04/12).
- Import has a 2.5 MB browser limit; one malformed grid case (elevation code 65535) passes `validateWorld`'s length check and throws `Invalid terrain grid.` from `compileWorld` after the import toast try/catch boundary (static risk; not reproduced in browser, worth tightening). Export toast means download initiated, not verified on disk.
- Undo/redo snapshots (`structuredClone(world)`, up to 35) now include the encoded grid (~0.5 MB strings at n=128); repeated generated-world edits hold several MB in memory until replaced. Memory impact unmeasured.

**Repair direction:** backup restore UI, rotation of previous-good snapshots, autosave, explicit slot management, catch compile errors in import handler, share/copy-on-write grid strings in undo snapshots.

## LP-06 — Terrain picking gated by base sphere

**v2 status — fixed.** `getHit()` raycasts `terrain.visibleMeshes()` first, normalizes the nearest hit relative to `origin`, and only falls back to the analytic base sphere when no mesh is hit. Elevated silhouettes and raised water above the base sphere are pickable; pending/hidden revision meshes are not pickable. Skirts remain eligible raycast triangles (possible edge hits at skirts). **Source:** `game.mjs` `getHit`.

## LP-07 — HUD FPS hides slow frames

**v2 status — fixed.** `tick` keeps clamped simulation `dt = clamp(rawDt, .001, .05)` for movement/camera, but FPS uses a separate smoothed `frameMs` updated from `min(rawDt, 2) × 1000` (so a 10 s stall contributes 2 s rather than 50 ms; minimum displayed rate ≈ 0.5 fps). It remains a smoothed HUD indicator, not a recorded performance metric; percentiles/traces are still required for performance claims. **Source:** `game.mjs` `tick`.

## LP-08 — Weak biome paint threshold behavior

**v2 status — fixed in generator 2; generator 1 preserved.**

- Generator 2 (`gen2.mjs`): a biome dab becomes the override when `a > 0.05` (`BIOME_THRESHOLD`); later eligible dabs replace earlier ones; final application requires `h > sea + 28` and biome not `ocean`/`lake` (inland water). There is no second weight gate, so a 6–100% strength dab at its centre works, while exactly 5% is excluded (strict `>`). The 24–28 m coastal band (`shore` is `< 24 m`) cannot be painted because overrides need `> sea + 28` and submerged/inland-water points are excluded. Unit tests cover 20%, 21%, 5%, 6% dabs and replacement order.
- Generator 1 worlds (including migrated v1 saves) keep the old `a > 0.20` / `weight > 0.22` behavior so their appearance stays bit-identical (golden tests). A v1 file made with a 21% biome stroke still shows the old behavior.

## LP-09 — Imported near-unit directions

**v2 status — fixed.** `validateWorld` runs every accepted stroke direction through `normalizeDirection`: vectors whose length is within 1e-9 of 1 are returned bit-identical; other lengths in `[0.9, 1.1]` are divided by length. Applies to v1 and v2 input. Unit test shows `[0,0,0.95]` → `[0,0,1]` and that `[0.6,0.8,0]` is untouched; generator-1 golden identity still passes.

## LP-10 — Polar heading continuity

**Status — remains (static risk / reproduce).** `basis()` computes east from `cross((0,1,0), d)` and substitutes fixed `(1,0,0)` when the cross product is tiny near poles; survey yaw is measured against this freshly computed basis, so heading/roll can jump when crossing a pole. Generator-2 climate also uses an east-tangent fallback near poles for rain shadow (deterministic, not camera-related). No transported tangent-frame orientation exists yet.

**Repair direction:** transport tangent orientation through survey movement or define/test polar compass behavior; verify both poles at low/high altitude.

## LP-11 — LOD, seams, and forest presentation

**v2 status — improved, still coarse.**

Improvements:

- Analytic normals in `buildTileData` (three field samples per top vertex, face-coordinate step 0.35 cell) make shading continuous across tile and cube-face boundaries and independent of neighbouring tile LOD; skirt vertices copy perimeter normals. Tests check unit length/outward orientation and finite-difference agreement.
- Generator 2 uses a per-fragment shader material (heights, water, temperature, moisture, density, detail interpolated from vertex attributes) so coastlines, lakes/rivers, biome blends, shore/rock/snow transitions are smooth inside triangles rather than vertex-colour stair-stepped. Generator 1 keeps vertex colours (`MeshStandardMaterial`), preserving legacy look.
- Forest colour uses the same `treeDensity` field as tree occupancy, so dense canopy areas look greener/darker consistently.
- Tree patches are computed in workers once the terrain revision settles, with survey view-bias (`treeFocusDirection`), up to 200 patches, 16 requests per 140 ms update; stale revisions ignored.
- Pending→active swap keeps a complete visible surface during edits.

Still open:

- LOD replacement remains discrete: parent remains visible until all four children are ready, then swaps to children with no geomorph/hysteresis band; either side of unequal LOD boundaries relies on skirts (analytic vertex normals are continuous across tiles/faces, but there is no crack-free edge stitching). Visible tree patches appear abruptly as worker results arrive; trees disappear entirely above 1,300 m clearance and when `treesPending`; no canopy impostor/proxy transition; 200-patch/nearest-first selection can pop at its radius edge. Cross-face tree continuity still relies on deterministic lattice/geometry.
- Tile resolution was raised to `TILE_N = 32` (33×33 + 128 skirt = 1217 vertices per tile) for smoother silhouettes; this triples vertex sampling cost per tile vs the old 20×20 layout and was validated in SwiftShader QA only. `MAX_CACHE` remains a target rather than a hard ceiling, and `pending`/`resolved` can take time to settle while a new close-range plan builds (see LP-04).
- No collider/layer-of-detail validation for future physics.
- Visual severity on real GPUs has not been reviewed; automated screenshots are SwiftShader.

**Checks:** descend/ascend repeatedly over the same forest, move across LOD boundaries and cube corners/edges, inspect steep ridges and lakeshores, and capture hardware frames. Verify no whole-tile flicker or missing trees after revision swaps.

## LP-12 — Atmosphere and sunlight presentation

**Status — remains (confirmed code behavior; art judgment pending).** Same additive limb sphere at 102,350 m toggled by altitude above base radius (>3,500 m); survey background lerps with `surveyHeight/17000`; no depth fog, clouds, physical sky, shadows, or saved time-of-day. Mode/altitude threshold crossings can pop. Directional light direction stays fixed as origin moves (not itself a bug). No change in v2.

## LP-13 — Input and browser lifecycle gaps

**v2 status — partially addressed.**

Fixed/verified:

- Fast drags now interpolate great-circle dabs (`step = 0.21×radius/RADIUS`) with the same 1,600 cap; playthrough verified a single-step fast drag commits multiple dabs.
- Terrain-first picking removes base-sphere silhouette gating.
- Loading overlay visible before synchronous Generate bake (one painted frame).
- Mobile layout: automated check at 390×780 confirms Tools button visible and collapses panel.
- Pointer cancel/lost capture discard uncommitted dabs; window blur clears keys and cancels gesture.

Still open:

- One global `gesture`; multi-touch/pinch zoom not implemented; on-screen movement pad exists but touch camera look/pinch and real-device performance unverified.
- Keyboard movement ignores keydown in inputs, but no general pause/menu system; world name input Enter/blur behavior only `onchange`.
- WebGL context loss shows a toast (`Graphics context lost. Save your world and refresh the page.`) and prevents default; no automatic resource restoration.
- Responsive QA covers one narrow width toggle only; tall/short layouts, keyboard-free import/export, focus order/screen reader labels beyond basic aria labels, and trackpad gestures need targeted passes.
- Clicking Save/shortcuts while a select/input focused: Ctrl/Cmd+S works; undo/redo ignored while inputs focused (documented behavior).

## LP-14 — Keep deliverable forms and manifest synchronized

**v2 status — changed; regenerated builds exist, maintenance risk and a file:// worker limit remain.** `tools/build-standalone.mjs` now bundles the multi-module dependency graph into a module registry, bundles the worker entry separately, and embeds the worker source string as `globalThis.__LP_WORKER_SOURCE__`. `terrain.mjs` `defaultCreateWorker()` consumes that string by creating a Blob URL module worker when present (otherwise loads `terrain.worker.mjs` by relative URL). Rebuilt outputs `prototype/Living_Planet_Rebuilt.html` (CDN, 382,339 bytes) and `prototype/Living_Planet_Offline.html` (offline, 1,799,391 bytes) were generated on 2026-12-15. Headless-Chrome smoke checks: over HTTP both boot the blank world and render terrain with 4 workers (`fallback: false`, `resolved: true`) and no console errors (the offline build also entered Bird mode and flap-climbed with zero errors); opened directly via `file://` both still render with no console errors but report `workers: 0`, `fallback: true` (Blob-URL module worker not healthy under file://, main-thread fallback carries terrain). Recommend HTTP serving and re-test the file:// worker path before offline single-file distribution. `MANIFEST.json` was refreshed for handoff edition 5 / game 0.5.0 / 2026-12-15 and `tools/verify-handoff.mjs` passes. The `file://` worker limitation remains: serve the standalone file over HTTP for worker-backed terrain.

## LP-15 — Grid resolution and static hydrology limits (new in v2)

**Status — scope limits.**

- The baked grid default is `n = 128`, giving `S = 129` vertices per cube-face edge and nominal cell spacing `2×100000/128 = 1562.5 m` (varying across the cube projection). Lakes and rivers can therefore only be represented at roughly 1–1.5 km scale; narrow streams are one channel cell wide (0.6–6 m carve, water `bank − 0.1`) and appear after bilinear water reconstruction, but their paths follow grid cells. Finer grids (up to n=192 in the format/API) improve detail but enlarge saves (approaching/over 2.5 MB import limit near n=192, e.g. base64 buffers scale with `(n+1)²`) and cost more to generate; the UI always generates n=128.
- Hydrology is generation-time only: no dynamic rivers/lakes from painted strokes, no runtime flow or erosion after edits, no water-depth simulation. Paint height operations can cover/expose baked water (inland water present where `h < wetLevel − 0.03`), but cannot create new hydrology. Sea level changes cover/expose baked terrain/water by classification but do not re-run erosion/hydrology.
- Inland water surface reconstruction (`sampleGrid`) blends wet water levels and dry terrain heights; it is smooth but not a physically conserved water body and can differ subtly from flat grid-cell lake levels inside cells (tests assert smooth shore behavior).
- Generator 2 climate/biomes are analytic heuristics (latitude, height lapse, noise, cos-latitude moisture bands, simple upwind rain shadow), not a climate simulation.

## v0.4.0 art and relief pass notes

- **Generator 2 was tuned in place (v0.4.0).** The baked grid format and saved world record are unchanged (format `version: 2`, `generator: 2`), but sampled mid-scale detail (ridged crag term from the same `fbm(48)` sample, rougher fine relief), biome palette/tints and tree species (`kind`) changed in code. Existing v0.2.0 saves keep their baked grid but re-evaluate detail/palette/trees with the v0.4.0 formulas; no v0.2-specific golden is kept (v1 golden compatibility remains exact). Future generator changes should bump the generator identifier or ship a retained evaluator.
- **Slope colour effects are render-only.** The gen2 CPU colour path (`terrainColorV2`) does not receive slope; steep-face rock exposure, snow-on-gentler-ground and lower water roughness (sun glints) are computed in `terrain-material.mjs` from the `aSlope` attribute and normals. CPU colours therefore differ slightly from GPU colours on steep slopes and over water.
- **Forest coverage is local.** Survey views show a soft tree-coverage disc (200 level-10 patches, 1,300 m clearance cutoff); distant forest is represented by terrain colour only. Tree assets are procedural merged low-poly meshes (no branch/leaf geometry, wind, or snow-capped variants).
- **Lighting/atmosphere additions.** A cool opposite sun fill (0.5) keeps night-side terrain readable; the hero atmosphere limb now varies with sun direction (warm twilight band, dim night side) and stars have per-star brightness/tint. No clouds, sun disc, shadows, or bloom are present.

## v0.4.0 asset rebuild notes

- **Assets rebuilt from scratch.** `tree-assets.mjs` now generates five deterministic multi-part low-poly assets (fir with seven jagged drooping bough whorls, pine with curved stem and flat canopy pads, broadleaf with forked branches and clustered lobes, bush, and boulder) with baked gradient vertex colours and per-instance tint/roll/scale variation. Tree records use species kinds `fir` / `pine` / `broadleaf` (legacy `conifer` normalises to `fir`); this is runtime data, not persisted, so save format v2 is unchanged.
- **Ground props.** Worker tree patches compute `{trees, rocks, bushes}` from the same per-cell field sample (no extra terrain evaluations); rocks/bushes appear on non-tree land cells by biome probability. Rendering adds up to two extra instanced draws per patch where props exist; software-rendered QA frame rates remain non-representative and total instance cost on low-end hardware is unmeasured.
- **UI asset sprite and mobile layout.** `index.html` embeds an inline SVG sprite (planet-with-ring brand mark in header and loading screen, colour-coded brush pictograms, action icons for view/zoom/save/export/import/random/generate/blank/undo/redo). All IDs, labels, keyboard access and tests are unchanged. Narrow-screen header now stacks the brand above wrapped action rows, with the panel moved down and kept scrollable so actions no longer overlap.
- **Generator 2 tuning continues in place.** Tree species selection changed without bumping the generator identifier (baked grid and format unchanged, v1 goldens exact).

## v0.5.0 bird flight notes

- **Raptor assets are procedural Three.js geometry.** `bird-assets.mjs` builds a 1,980-triangle golden-eagle-style raptor (lofted body/head, hooked beak, glossy eyes, tucked talons, fanned banded tail, layered golden coverts/secondaries and dark splayed primaries) with flat-shaded vertex-colour feathers, keratin beak/feet and glossy eye materials. No external models, textures or licences are involved. From behind/above the chase view the pale/golden back-of-head and tail mass reads somewhat simplified at minimum zoom; close-up review (`07e-bird-close.png`) shows the feather layers and wings.
- **Flight is force-based with a stability-augmented lift trim.** Real SI gravity, `½ρV²SCL(α)` lift, induced/parasitic/stall drag, flap thrust, tuck/brake drag-area changes, altitude-thinned air and banked 1/cosφ load are simulated in planet-centred coordinates. Pitch input commands flight-path angle and an automatic trim solves required CL through the stall curve, rather than simulating raw control-surface pitch inertia. This removes phugoid looping and makes keyboard/touch flight approachable; stall, dive acceleration, energy bleed without flapping, banked induced drag and density-altitude effects remain physical. There is no sideslip/yaw inertia model, weather, wind, thermals or ridge lift.
- **Collision is sampled-surface only.** `birdSurface(dir)` calls `field(compiled, dir).surface` once per public physics step; contact within 1.2 m snaps to clearance, records impact and triggers 1.35 s freeze/splash toast/auto-relaunch. Trees, buildings and triangle-level mesh gaps are not colliders; a bird can pass through tree crowns above ground clearance.
- **Flight state is ephemeral.** Bird pose/velocity/bank/camera distance are not persisted; Save in Bird mode still writes only the canonical world. `replaceWorld` (undo, import, sea change, blank, generate) exits Bird to God view.
- **Performance is unmeasured on real GPUs.** Dense forest in headless SwiftShader can drop to ~1 fps, and because simulation `dt` is clamped to 0.05 s the bird moves in slow motion relative to wall time there. Flight HUD updates every 80 ms; bottom HUD every 300 ms. Tree streaming above 1,300 m AGL still hides vegetation entirely.
- **Tuning in place.** `gen2` tree species/scatter and visual assets changed in v0.4.0; v0.5.0 alters no generator, palette, grid, save or v1 semantics.

## Additional v2-specific notes and minor inconsistencies

- **Legacy schema prose:** `schemas/planet-v1.schema.json` is intentionally preserved as the historical v1 schema and still names the old 1.5 MB browser limit (runtime limit is 2.5 MB for both formats; `planet-v2.schema.json` documents the current schema). The UI header now reads `World forge · 0.5`.
- **Defaults/limits differences:** format `landFraction` range 0.05–0.9 vs UI slider 10–80%; imported sea level allows ±2000 m while slider is ±500 m (display shows true value, thumb clamped).
- **Design-doc vs code discrepancies:** documented in doc 04 §9 (no `min(h, water−0.4)` clamp in code; climate constants tuned; desert palette differs slightly; override uses `>` 28). The design doc is a historical contract; code is authoritative.
- **`AGENTS.md`** was refreshed for v2 (module map, workers, v2 format) and is again consistent with the docs.
- **Name field** can become empty string via imported files (validator preserves empty strings), while UI trims empty to `Untitled world`; export filename falls back to `living-planet`.
- **Generator 2 generated worlds and `generated: false`:** a blank generator-2 canvas has `grid: null`; importing a v2 file with `generator: 2, generated: true, grid: null` is rejected. If you hand-author saves, set both consistently.
- **`world.test.mjs` vs golden tests:** `world.test.mjs` now exercises generator 2 by default; legacy guarantees live in `v1-golden.test.mjs` using explicit generator 1.

## Explicit scope limits (not issues to “fix” accidentally)

The survey camera is still a height-following free camera; Bird mode is a flying procedural raptor with sampled terrain/water clearance, but there is no landing/perching, walking animal, tree/rigid-body/triangle collision, weather/thermals/wind, ecology, multiplayer, caves/overhangs, individual tree planting/removal persistence, autosave/multi-slot library, bookmarks/player-position persistence, cloud saves, desktop installer, or TypeScript/Vite/React/WebGPU/Rapier implementation. Generator 1 legacy worlds do not gain lakes/rivers, new biomes, blended colours, or the gen2 shader; they intentionally retain old appearance and rules. These should remain clearly described as future work until implemented and verified.

## The next agent's first tasks

1. **Close verification gaps on real hardware:** run the browser playthrough and a manual session (including Bird mode over forest and mountains) on a named GPU/browser, capture unclamped frame times, worker counts, cache/pending behavior, memory/VRAM trends, and review gen2 shader visuals plus the raptor silhouette/camera framing. Re-check survey/bird settle timing and tree requests at low altitude.
2. **Continue distribution hygiene:** v0.5.0 standalone builds are rebuilt and smoke-checked over HTTP (4 workers, including bird flight in the offline build) and `file://` (main-thread fallback); a full playthrough on the standalone files and hardware-browser checks remain. Keep `MANIFEST.json` refreshed for future releases.
3. **Harden persistence & save recovery:** catch grid-decode errors inside import handler, add backup restore/rotation and autosave decisions, avoid duplicating grid strings across undo snapshots.
4. **Extend traversal/physics carefully:** use canonical `field`/grid plus validated collision meshes (not render meshes alone), respect `stats.resolved`/revision swap, solve polar heading and collision/landing, then add landing/perching, optional thermals/wind and the walking-animal journey without changing generators or save identity.

Use [10-TESTING-AND-ACCEPTANCE.md](10-TESTING-AND-ACCEPTANCE.md) for test commands and the acceptance matrix. Update this register with evidence whenever behavior changes.
