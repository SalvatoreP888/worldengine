# Testing and acceptance guide

## 1. Evidence boundaries

- **CPU unit tests** (`project/tests/*.test.mjs`) run in Node without Three.js or a GPU and establish world/grid/gen2/terrain-core/v1-invariant behavior. They do not render WebGL.
- **Browser QA harness** (`tools/browser/`, `tools/qa/`) drives real headless Chrome over the DevTools Protocol with **software WebGL (SwiftShader)**. It verifies module/worker loading, DOM controls, rendering presence, input, storage, file upload/download, and absence of blank terrain frames in that environment. It is not a hardware GPU benchmark or a manual human playthrough.
- **Example checker** (`tools/check-examples.mjs`) validates the three fixtures through the runtime importer and CPU determinism; it is not a browser or JSON Schema validator.
- **Baseline records** under `verification/` (edition 1) remain evidence of the v0.1 handoff checks; the appended v2 section records December 2026 runs.

Observed in this workspace (see `verification/VERIFICATION-REPORT.md` for details and final numbers): Node v24.18.0, **54 passing unit tests in 6 files**, example checker passed, and the browser playthrough run on headless Chrome with SwiftShader. Re-run the commands yourself; counts may grow if follow-up tests are added.

## 2. Reproduce the checks

Node is not on `PATH` on this machine; use `C:\Users\sal\.unsloth\node\node.exe` (version 24.18.0). From `project/`:

```powershell
& 'C:\Users\sal\.unsloth\node\node.exe' --test tests/*.test.mjs
# equivalent when node is on PATH: npm test
```

From the repository root:

```powershell
& 'C:\Users\sal\.unsloth\node\node.exe' tools/check-examples.mjs
& 'C:\Users\sal\.unsloth\node\node.exe' tools/verify-handoff.mjs      # verifies the regenerated edition-4 MANIFEST.json
& 'C:\Users\sal\.unsloth\node\node.exe' tools/browser/smoke.mjs
& 'C:\Users\sal\.unsloth\node\node.exe' tools/browser/smoke.mjs --new-ui
& 'C:\Users\sal\.unsloth\node\node.exe' tools/qa/worldgen-playthrough.mjs
```

Syntax checks:

```powershell
foreach ($f in 'core','v1','grid','gen2','world','terrain-core','terrain-material','terrain.worker','terrain','game') {
  & 'C:\Users\sal\.unsloth\node\node.exe' --check "project/src/$f.mjs"
}
& 'C:\Users\sal\.unsloth\node\node.exe' --check project/server.mjs
```

Browser QA requirements: Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe` (or `LP_CHROME`), `project/node_modules/three` installed, Node 24 built-ins. Default QA output: `C:\Users\sal\AppData\Local\Temp\opencode\lp-qa\`; playthrough screenshots/report in `…\playthrough\`. Each run uses a fresh temporary profile and spawns/kills its own server and Chrome.

## 3. Unit test inventory (6 files, 54 tests as of this writing)

### `project/tests/world.test.mjs` — 10 tests (generator-2 defaults unless stated)

| Test | Coverage | Does not prove |
|---|---|---|
| `100 km radius and ocean-covered blank world` | `RADIUS=100000`, `VERSION=2`, `GENERATOR=2`, blank field ocean/water=0, surface area | Rendering or exhaustive coverage |
| `painting changes geography and can restore ocean` | Land, raise, forest, ocean at a direction in gen2 | DOM input, interpolation, meshes |
| `paint stroke is localized on a sphere` | Opposite-side sample unchanged | Boundaries or all radii |
| `seeded terrain deterministic and contains land and sea` | `newWorld(17,true,{gridN:48})` grid equality + field equality, land & sea present | Worker/GPU determinism |
| `neighbor cube faces use the same global surface and agree at shared vertices` | Shared face-edge directions and fields agree (gen2 grid) | Normals, cracks, collision, every edge coordinate |
| `coarse and fine tiles share exact common sample coordinates` | One parent/child coordinate overlap | LOD transitions/worker ordering |
| `face projection inverts the cube sphere` | Three interior points per face | Poles/boundaries |
| `versioned save round trip keeps terrain and tree identity` | Blank gen2 world with land+forest strokes round-trips through JSON/validate/compile; fields/treeAt equal | Browser storage, camera persistence, legacy migration |
| `invalid or unsupported save rejected` | Wrong radius/version/generator/settings, bad stroke, missing/bad grid rejected | Every validator branch, base64/decode edge cases |
| `generated world can be saved, validated and rebuilt identically` | `generateWorld(42, {landFraction:0.5, style:'archipelago'}, {gridN:32, name:'Isles'})` round-trips through JSON/validate; field, colour, and treeAt identical after recompile | Browser storage, camera persistence, legacy migration |

### `project/tests/gen2.test.mjs` — 11 tests

| Test | Coverage |
|---|---|
| `gen2 landFraction setting is honoured across styles and seeds` | Weighted land share within 0.055 of 0.25/0.5/0.7 targets across continents/archipelago/highlands, gridN 40 |
| `gen2 generation is deterministic and varies by seed and style` | Deep-equal repeated generation; elevation differs by seed/style; mountains > 1200 m |
| `spatial stroke index matches naive evaluation exactly` | 60 varied strokes (including 55 km and 300 m radii), 240 random samples + dab centres deep-equal with index disabled |
| `1600 strokes stay fast with the stroke index and remain correct` | Compile/sample timing bounds and equality vs naive for max dabs |
| `biome paint uses one consistent threshold and later eligible dabs replace earlier ones` | 20% works, 21% grass replaces forest, 5% ignored (strict > 0.05), 6% applies |
| `land and ocean targets follow sea level in gen2` | Shifting sea by 400 m shifts land/ocean target by same amount |
| `imported near-unit directions are normalized while unit vectors stay bit-identical` | `[0,0,0.95]` → `[0,0,1]`; `[0.6,0.8,0]` untouched; tiny brush centre works |
| `generated worlds contain inland lakes/rivers rendered as water and excluded from trees` | Grid 64 sample: water cells above sea have biome lake/shore, surface=water, blue-ish colour; at least one lake/river |
| `inland water reconstruction meets the shore smoothly inside each grid cell` | Synthetic 4-cell grid: corner water, weighted cell centre, approaches dry terrain, dry cell returns NO_WATER; generated seed 17 has lakes with surface=water |
| `gen2 trees are deterministic, sparse-or-dense by canopy density and never on water` | treeAt reproducible; forest, h≥sea+35, not underwater, size range, id format; treeDensity range 0.1–1 |
| `default grid generation completes within budget and save payload stays compact` | Default 128 grid under 5 s, JSON < 700 KB, validated round-trip land share within 0.06 target |

### `project/tests/grid.test.mjs` — 9 tests

| Test | Coverage |
|---|---|
| `constants, defaults and vertex addressing` | GRID_N, quant, offset, NO_WATER, sentinel code, styles, defaults, vertex index/address derivation |
| `neighbour table: order, edges, corners, distinct slots and physical symmetry` | 8-neighbour ordering, folded edge/corner adjacency, 8 distinct slots, physical symmetry |
| `duplicate vertices: count, sync and bit-identical generated copies` | Shared edge/corner groups count and sync; generated duplicate arrays equal |
| `sampleGrid is continuous across face seams and cube corners` | Bilinear sampling continuity across seams/corners |
| `land calibration hits target land share across styles, fractions and seeds` | Weighted land share matches requested fractions |
| `generation is deterministic and varies by seed, style and options` | Same input deep-equal output/stats; seed/style/n variation |
| `hydrology: seeds 17/42/13428 have inland water, valid levels and stable elevation range` | Lake/river cells exist, water levels valid, elevation clamped |
| `encode/decode round-trips within quantisation error, preserves NO_WATER and rejects bad payloads` | u16q encoding error tolerance, water sentinel, invalid payload rejection |
| `default 128 grid generation completes within budget and reports stats` | Generation time bound and stats fields |

### `project/tests/terrain.test.mjs` — 16 tests (pure helpers + module checks; no browser)

| Test | Coverage |
|---|---|
| `buildTileData produces a 33x33 sample grid plus a 128-vertex skirt layout` | TILE_N=32/STRIDE=33/VERTICES=1217/INDICES=6912, buffer lengths |
| `tileDesc and rootTiles expose the original descriptor values with plain centres` | Descriptor fields/centres, 6 roots |
| `positions are local to the tile centre and reconstruct RADIUS + surface` | Vertex reconstruction from field surface, local origin convention |
| `skirts hang by the clamped depth, follow perimeter directions and dim colours to 80%` | Skirt positions/colours/normals copied |
| `top triangles wind outward from the planet centre on every cube face` | Winding orientation on all 6 faces |
| `analytic normals are unit length, outward and match the finite-difference formula` | Normal unit length, outward dot, finite-difference agreement, skirt normals |
| `generator 2 tiles carry per-vertex colour attributes over top and skirt` | aH/aWater/aTemp/aMoist/aDensity/aDetail/aSlope lengths and values incl. skirt copies; gen1 tiles omit them |
| `gen2 terrain material injects shader attributes, uniform and palette` | `createGen2Material` source contains attribute/uniform/palette tokens, slope shading tokens, water-roughness override and custom cache key |
| `buildTileData is deterministic, does not mutate inputs and accepts cloned descriptors` | Determinism/clone safety |
| `buildTreePatchData returns deterministic tree lists over the 16x16 global lattice` | Tree patch validation, count/order, tree fields `{d,h,size,shade,kind}` with kinds `fir`/`pine`/`broadleaf`; generator-1 prop lists empty |
| `generator 2 patches scatter deterministic trees, boulders and shrubs from one field sample` | Gen2 land+forest fixture: patches yield trees plus rock/bush props with valid fields and deterministic re-evaluation |
| `createTileBounds is conservative for sampled points inside a tile` | Angular bounds contain sampled interior points across levels |
| `tilesIntersectCaps catches every cap that touches sampled tile directions` | True positives/negatives for caps on tile bounds |
| `tile bounds are tight enough to reuse deep tiles outside a small cap` | Deep tiles outside a small cap are not flagged dirty |
| `worker and terrain modules pass node --check` | Syntax check of worker/core/manager/related modules |
| `TerrainManager is exported and validates its constructor arguments` | Constructor argument validation |

### `project/tests/v1-golden.test.mjs` — 3 tests (+ `v1-golden.json`)

| Test | Coverage |
|---|---|
| `v1 legacy worlds reproduce the pre-upgrade field, color and tree golden output` | For generated seeds 17/2026, painted-island fixture, and blank+strokes, with explicit generator 1: exact h/biome/colour/keys (six-key sample) and tree cells match pre-v2 golden values within 1e-12 |
| `v1 files migrate to canonical v2 records while preserving generator 1 and identity` | `painted-island` v1 → v2 generator 1, default settings, grid null, strokes unchanged, compatible re-validation, field equality |
| `blank v1 world golden fixture still matches when built through validateWorld` | Hand-written v1 blank+strokes JSON → canonical generator 1 → matches golden |

### `project/tests/tree-assets.test.mjs` — 5 tests

| Test | Coverage |
|---|---|
| `fir asset is a layered, drooping-whorl conifer with bark trunk and spire` | Attributes, unit normals, vertex budget, height/bounds, trunk base at origin, green foliage + bark colours, deterministic rebuild |
| `pine asset has a curved stem and flat umbrella pads distinct from the fir` | Height/base bounds, upper-crown vertex distribution, species geometry distinctness, green dominance |
| `broadleaf asset has a forked trunk and clustered canopy lobes` | Height/width bounds, vertex budget, green leaf + brown trunk/branch colours |
| `bush and rock ground-prop assets are compact deterministic low-poly meshes` | Bounds, vertex budgets, green bush / stone-grey rock colour dominance, deterministic rock rebuild |
| `getTreeAssets caches the rebuilt asset family and shared flat-shaded material` | Cached fir/pine/broadleaf/bush/rock geometries, `MeshStandardMaterial` vertexColors/flatShading, legacy conifer alias |

## 4. Browser QA scripts

### `tools/browser/smoke.mjs`

Boots page (starts `project/server.mjs` on free port unless `--url`), waits for `#loading` hidden, `window.planetDebug`, and tiles > 0; checks WebGL canvas size/context, captures `01-start.png`, checks screenshot brightness, collects console/exceptions/log errors, exits non-zero on failure. `--new-ui` reports presence/properties of `#seed`, `#land`, `#style`, `#random-seed`, `#land-out` (report-only). Benign favicon 404 and SwiftShader ReadPixels warnings are ignored as failures but counted.

### `tools/qa/worldgen-playthrough.mjs` (39 checks)

Scenario sections:

- **A. Fresh boot** (3 checks): canonical v2 blank world seed 13428; terrain visible with worker pool (`tiles>0, workers>0, fallback=false`); no boot console errors.
- **B. Generate seed 17 continents 38%** (5): world record has settings + grid n=128 `u16q`; sampled weighted land share 31–45% (observed 0.380); biomes include forest/grass/ocean/lake; max height > 1200 m (observed 4557 m); `#world-state` shows `Generated terrain · seed 17 · 38% land`.
- **C. Zoom and rotate** (1): no blank terrain frames so far.
- **D. Paint slow + fast drag, undo/redo** (5): slow drag adds >3 interpolated dabs; undo enabled + unsaved edit count; one-step fast drag adds ≥3 dabs; Ctrl+Z/Ctrl+Shift+Z restore counts; undo/redo buttons restore counts.
- **E. Sea level** (1): slider to 200 m applies and displays `200 m`.
- **F. Explore forest** (4 checks in observed runs): find forest sample; center orbit view on it; Alt-click enters survey and W moves camera >5 m; descend with Q and wait for trees > 0 at forest-floor clearance; screenshot. (If no forest sample is found the `if (forest)` block is skipped and the check count drops by 4; observed runs found forest at h=283 m.)
- **G. Variations** (6): seed 42 archipelago 60% land share 52–68%; archipelago biome mix includes ocean/lakes; seed 2026 highlands 30% land share 23–37%; Random updates world seed and seed field while keeping style/land; an out-of-range typed seed (`999999999999`) falls back to a valid random seed and syncs the field; no blank terrain frames across all edits/generations (zeroFrames = 0, min tiles > 0).
- **H. Save and reload** (2): save writes `living-planet-world-v2` with name and `Saved locally` status; reload restores name, seed, generated flag, identical grid elevation string, strokes.
- **I. Legacy v1 save** (3): preload `living-planet-world-v1` with `painted-island`; loads as canonical v2 generator 1, grid null, same stroke count; terrain renders; sample has six keys.
- **J. Import/undo** (4): v2 generated file (seed 99, highlands, grid 64) imports; invalid file shows `Unsupported…` toast and preserves world; legacy v1 file imports as generator 1; Undo restores seed 99.
- **K. Export** (1): clicking Export downloads `Imported-Test.planet.json`, file parses and passes `validateWorld`, seed 99/grid 64.
- **L. Corrupt local save recovery** (1): corrupt `living-planet-world-v2` string is copied to `living-planet-world-v2-backup`, fresh blank world boots, toast visible.
- **M. Responsive layout** (2): at 390×780 Tools toggle visible and clicking collapses panel; screenshot.
- **Errors** (1): no console/page errors across the whole session.

The playthrough writes `playthrough\report.json` (`ok`, `passed`, `failed`, `checks`, `screenshots`) and PNGs `00-blank.png`, `01-seed17.png`, `02-seed17-zoom.png`, `03-painted.png`, `04-sea200.png`, `05-survey.png`, `06-survey-forest.png`, `07-archipelago.png`, `08-highlands.png`, `09-reloaded.png`, `10-legacy-painted.png`, `11-imported.png`, `12-mobile.png`.

### `tools/qa/visual-review.mjs` (art review)

Generates screenshots under `QA_TMP_DIR\visual-review\` and records console errors in `errors.json`: seed 17 overview (`01-seed17-overview.png`), sun-angle 215° terminator/atmosphere (`02-seed17-sun215.png`), coast zoom (`03-seed17-zoom.png`), seed 42 archipelago (`04-archipelago.png`), seed 2026 highlands overview + highest-peak zoom (`05-highlands.png`, `05b-highlands-zoom.png`), daylight forest survey descent (`06-forest-survey.png`), canopy-level asset close-up (`06b-forest-close.png`), higher forest view (`07-forest-higher.png`) and mobile layout (`08-mobile.png`). It asserts nothing itself; screenshots are inspected manually and the script prints any collected page errors.

## 5. Acceptance matrix v2

Items marked **[auto]** are covered by the automated playthrough/unit tests; those marked **[manual]** need human/hardware verification. `P1/P2` refer to `docs/09-KNOWN-ISSUES.md`.

### A. Start, generator controls, creation

| ID | Action | Required result / evidence |
|---|---|---|
| G01 [auto] | Fresh profile load | v2 blank world, workers active, `#loading` hides, no errors, visible globe |
| G02 [auto] | Seed 17, Land 38, Continents, Generate | Loading overlay appears then hides; world v2 generated grid n=128 u16q settings; world-state text correct; undo works |
| G03 [auto] | Seed 42 Land 60 Archipelago; seed 2026 Land 30 Highlands | Land share within tolerance, style stored, lakes present, different layouts |
| G04 [auto] | Click Random | `#seed` matches new world seed; current land/style reused; generated |
| G05 [auto] | Enter out-of-range/empty/invalid seed and Generate | Out-of-range seed falls back to a valid random seed and syncs `#seed`; generation proceeds (playthrough checks an out-of-range value; empty/invalid text shares the same code path—manual spot-check) |
| G06 [auto/manual] | Adjust Land slider/style select without Generate | Output updates; world data and terrain unchanged; no undo step |
| G07 [manual] | Blank ocean after edits | Blank generator-2 canvas, sea resets 0, name kept, strokes cleared, undo restores previous world (not in the automated playthrough) |
| G08 [manual] | Generate on slow machine | Loading overlay visible before freeze; bake time acceptable; UI recovers; no partial world |
| G09 [manual] | Standalone HTML (CDN/offline rebuilt) | Loads, WebGL renders, no console errors. Headless smoke 2026-12-15: over HTTP both boot v2 blank world with 4 workers/`fallback:false`/`resolved:true`; via `file://` both render via main-thread fallback with 0 workers. Full playthrough on standalone still manual |

### B. Painting, biome thresholds, sea level

| ID | Action | Required result / evidence |
|---|---|---|
| E01 [auto] | Paint slow drag and fast single-step drag | Interpolated dabs (>3); one undo step per gesture; release commits |
| E02 [manual] | Paint across cube-face edge and corner | Terrain/biome continuous; no cracks/streaming artifacts; water reconstruction smooth |
| E03 [auto] | Undo/redo buttons and keyboard | Restores dab counts/snapshots; buttons disabled appropriately |
| E04 [manual] | Raise/Lower/Ocean/Land at different sea levels | Gen2 targets relative to sea; gen1 legacy worlds keep old absolute targets |
| E05 [manual] | Biome paints at 5%, 6%, 20%, 21%, 85%, overlapping | Gen2: 5% ignored, ≥6% eligible, later dab replaces, shore<24/water/lake excluded, 24–28 m band unpainted; gen1 old behavior |
| E06 [auto/manual] | Sea slider to ±200 and extreme | Playthrough checks +200 label/world; manual check extreme shoreline/water/tree updates and undo |
| E07 [manual] | Paint over lake/river and raise above wet level | Water disappears locally when terrain reaches wet level; painting cannot create new rivers |
| E08 [auto] | Monitor for blank tiles across edits/generations | No frame with 0 visible tiles; old terrain visible during pending rebuilds |
| E09 [manual] | Paint a raised silhouette near limb | Terrain-first pick hits raised silhouette beyond base sphere |
| E10 [manual] | Reach 1,600 dabs in a world | Limit toast appears; further dabs skipped; world remains saveable/undoable |

### C. Terrain engine, cameras, trees

| ID | Action | Required result / evidence |
|---|---|---|
| C01 [auto/manual] | Orbit via right/Shift/Rotate, zoom wheel/± | Predictable camera, no accidental paint |
| C02 [auto] | Find forest, Alt-click, W flight, Q descent | Survey entered at picked point; camera moves; trees appear near forest floor |
| C03 [manual] | WASD/QE/Shift, move pad narrow layout | Expected movement, no stuck keys after blur/release |
| C04 [auto/manual] | Save/reload and revisit | Same grid/field/tree identity; deterministic geometry |
| C05 [manual] | Descend to 3–10 m over rugged/lake terrain, LOD boundaries | Record clearance vs visible triangles, LOD swaps, tree pop; no gaping holes; LP-03/LP-11 documented |
| C06 [manual] | Traverse cube edges, corners, poles | No cracks/flips; pole heading LP-10 reproduced/known |
| C07 [manual] | Switch God ↔ Survey repeatedly | Panels/HUD/mode labels correct; intentional altitude resets understood |
| C08 [auto/manual] | Trees near/far threshold, survey look-ahead, forest colour match | Playthrough trees >0; manual review of cutoff, popping, performance, forest colour vs density |
| C09 [manual] | Inspect all six faces with wireframe/normal debug | Outward winding/normals; shader colours smooth across tiles/edges; lake/river shorelines smooth |
| C10 [manual] | Inspect legacy v1 world vs gen2 world | v1 uses vertex-colour material and old palette/biomes; gen2 uses fragment shader; both render without console errors |
| C11 [manual] | Check `planetDebug.stats()` during pending/swap, worker failure | workers/pending/resolved/fallback accurate; fallback builds bounded; terrain never blanks |

### D. Saves, formats, recovery

| ID | Action | Required result / evidence |
|---|---|---|
| S01 [auto] | Save generated world with name, reload | v2 key written; world identical incl. grid elevation string |
| S02 [auto] | Export downloaded file; validate | Pretty JSON parses, `validateWorld` passes, seed/grid preserved |
| S03 [auto] | Import v2 file, invalid file, legacy v1 file, Undo | Valid import replaces and is undoable; invalid rejected with toast and world preserved; v1 imports as generator 1 |
| S04 [auto] | Preload legacy v1 localStorage and reload | Canonical v2 generator 1, grid null, strokes kept, six-key samples, visible terrain |
| S05 [auto] | Corrupt v2 localStorage and reload | Backup key holds raw text; fresh blank world; toast explains |
| S06 [manual] | Import file > 2,500,000 bytes; n=192 generated file | Rejected with `World file is too large`; near-limit grid behavior documented |
| S07 [manual] | Wrong radius/version/generator/settings/grid base64/dab lengths; elevation code 65535 grid | Validation errors; check LP-05 grid-decode edge case and toast |
| S08 [manual] | localStorage write failure (quota/private mode) | Failure toast suggests export; in-memory world export still works |
| S09 [manual] | Two tabs / autosave absence | Last-writer behavior understood; no autosave expected |
| S10 [manual] | Imported near-unit stroke direction (length 0.95) | Normalized on import; unit vectors unchanged; both formats |

### E. Lifecycle, layout, accessibility

| ID | Action | Required result / evidence |
|---|---|---|
| U01 [manual] | Focus name/seed/land/style inputs | Typing does not trigger shortcuts/painting; Ctrl+S still saves |
| U02 [manual] | Pointer cancel/blur mid-drag; touch/trackpad | Gesture cancelled without saving dabs; keys cleared; no stuck movement/paint |
| U03 [auto/manual] | 390×780 portrait, 1280×800, tall/short sizes | Playthrough checks Tools toggle collapse; manual check controls reachable, overflow/scroll, HUD readable |
| U04 [manual] | Keyboard-only use and labels | Focus visible, controls reachable; gaps tracked |
| U05 [manual] | Trigger WebGL context loss | Toast instructs save/refresh; no false automatic recovery claim |
| U06 [manual] | Background tab then return | No jump/stuck input; selection/trees resume |

## 6. Performance measurement

The HUD FPS now uses the real unclamped interval (capped at 2 s per frame) but remains smoothed and informational. For performance evidence use browser traces/timers on **named hardware** (not SwiftShader): record startup, Generate bake time/freeze, orbit steady frame time, selection churn/cache size, worker counts, tree request latency, paint commit/pending→swap time, memory/VRAM trends, and real frame-time percentiles over fixed seeded routes and stroke counts.

Diagnostics:

```js
planetDebug.stats();   // mode, tiles, cache, trees, radius, eye, generator, pending, resolved, workers, fallback
planetDebug.getWorld();// clone of canonical v2 world
planetDebug.sample([0,0,1]); // authoritative field sample (gen2 includes water)
```

`stats()` does not expose GPU timings, queue lengths beyond pending, memory, or collision readiness. Node tests print a few timing/payload lines (grid generation, serialized bytes, indexed stroke sampling) but assert only generous bounds. Do not convert SwiftShader screenshots' HUD fps into a hardware claim.

## 7. Acceptance gates

- **Gate A — Reproducible current prototype (v2):** source + pinned dependency launch; unit tests and example checks pass; headless browser smoke/playthrough pass (generator controls, save/reload, legacy migration, import/export, recovery, mobile, no console errors, no blank frames). Status: met in software-WebGL automation; named-hardware manual baseline still open.
- **Gate B — Stable terrain foundation:** paint commits retain coherent surface (met); traversal collision/clearance contract (open); face/pole/LOD traversal without blocking defects (partially addressed; LP-10/LP-11 open); hardware frame timings/memory bounded (open); repeated edit/reload preserves geography and tree identity (unit tests pass).
- **Gate C — Safe creature expansion:** bird avatar using canonical geography, landing waits for valid destination/collision, walking animal grounded with tested collision, save/reload preserves documented state, generators/v1 compatibility preserved. Not started.

## 8. Suggested result template

```text
Test ID:
Source revision / manifest:
Browser/OS/hardware/GPU:
Viewport/DPR:
Seed / generator / settings / sea / stroke count / fixture:
Steps performed:
Expected behavior:
Observed behavior:
Result: PASS / FAIL / BLOCKED / NOT RUN
Evidence files (screenshots/report/trace):
Known limitations / follow-up issue:
```
