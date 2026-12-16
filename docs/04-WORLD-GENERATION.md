# 04 — World generation and editing (format v2, generators 1 and 2)

This is a source-grounded description of the pure world modules in `project/src/`:

- `core.mjs` — constants, math, hash/noise/fbm, cube-face addressing, base64 helpers.
- `v1.mjs` — the **locked** legacy generator 1 evaluator (exact original v0.1 recipe).
- `grid.mjs` — cube-face grid topology, generator 2 terrain recipe, erosion, hydrology, lakes/rivers, quantized encoding, bilinear sampling.
- `gen2.mjs` — generator 2 field evaluation (grid + detail + strokes + climate/biomes + water), blended colours, canopy density, climate-driven tree species (`classifyTreeKind`) and per-cell ground-prop scatter (`cellScatterV2`).
- `world.mjs` — public facade and save validation/dispatch.

All distances are metres unless marked as cube coordinates, radians, or dimensionless noise. **`RADIUS = 100000`, `VERSION = 2`, `GENERATOR = 2`** (`core.mjs`). The design contract is `docs/superpowers/specs/2026-12-15-world-generation-v2-design.md`; where this document and the code differ, the code is authoritative (see the closing "Notes and known discrepancies").

## 1. Fixed planet and pure sampling

`RADIUS = 100000` is the fixed 100 km base radius. Every world record carries `radius`, and `validateWorld` requires exactly `100000`. At a unit direction `d = [x,y,z]` from the centre, a height `h` places the terrain point at:

```text
P = d × (100000 + h)
```

The generator 2 sample also carries a water level `water`; the rendered/sampled surface is `surface = max(h, water)`. Underwater seabed heights still exist in the field, but the visible mesh surface sits at the water level. There is no separate fluid solver or transparent ocean mesh.

`field(compiled, d)` is deterministic for the same inputs and implementation: no clock, random draw, camera state, visit order, or rendering object. Callers pass unit directions (`planetDebug.sample` normalizes for convenience). `compileWorld` dispatches on `generator` (1 → `v1.mjs`, 2 → `gen2.mjs`); it never mutates its input.

Public constants exported from `world.mjs`:

| Export | Value |
|---|---|
| `RADIUS` | `100000` |
| `VERSION` | `2` |
| `GENERATOR` | `2` |
| `TOOLS` | `['land','ocean','raise','lower','forest','grass','desert','snow']` |
| `BIOMES` | `['forest','grass','desert','snow','tundra','savanna']` (land biomes; field also returns `shore`, `ocean`, `lake`) |
| `STYLES` | `['continents','archipelago','highlands']` |
| `DEFAULT_SETTINGS` | `{ landFraction: 0.38, style: 'continents' }` |
| `MAX_STROKES` | `1600` |
| `MAX_SEED` | `4294967295` |

`normalizeSettings(settings)` clamps a finite `landFraction` to `[0.05, 0.9]` (default `0.38`), keeps a valid `style` (default `continents`), and drops unknown keys.

### World constructors (v2 records)

- `newWorld(seed = 13428, generated = false, options = {})`
  - `seed` is coerced with `>>> 0`.
  - `options.generator` defaults to `GENERATOR` (2). Passing `{ generator: 1 }` returns a canonical v2 record with `generator: 1`, default `settings`, `grid: null`, and the requested `generated` flag; the legacy recipe is evaluated lazily by `v1.mjs`.
  - With generator 2 and `generated: true`, calls `generateWorld(seed, options.settings ?? {}, { gridN: options.gridN, name: options.name })` and bakes the grid synchronously.
  - With generator 2 and `generated: false` (or omitted), returns a blank-ocean canvas world with normalized settings, `grid: null`, the default/`options.name` name, `sea: 0`, empty strokes.
- `generateWorld(seed = 13428, settings = {}, options = {})`
  - Normalizes settings; coerces seed with `>>> 0`; picks `n = clamp(Math.round(options.gridN), 16, 192)` when `options.gridN` is finite, otherwise `GRID_N = 128`.
  - Calls `generateGrid(seed, settings, { n })` then `encodeGrid`.
  - Returns `{ version: 2, generator: 2, radius: 100000, name: options.name ?? 'Untitled world', seed, generated: true, sea: 0, settings, grid, strokes: [] }`. Generation stats are not stored in the world.
- `makeStroke(tool, direction, radius, strength)` — normalizes `direction`, clamps radius to `[300, 55000]` m and strength to `[0.05, 1]`; returns `{ tool, d, r, s }`.

`compileWorld(world)` derives a compiled copy:

- **Generator 1:** calls `v1.compileWorld` with cloned stroke records (adding `edge`), returns the compiled object tagged `_compiled`, `generator: 1`, default `settings`, `grid: null`.
- **Generator 2:** copies each stroke (`d` cloned) and adds `edge = cos(r / RADIUS)`; normalizes settings; decodes `world.grid` once per encoded-grid object via a `WeakMap` cache (`_grid`, shared across paint edits because `{ ...world, strokes: [...] }` keeps the same grid object); builds a spatial stroke index (`_strokeBuckets`) with `buildStrokeIndex`; tags `_compiled`.

## 2. Noise primitives (`core.mjs`)

### `hash(x, y, z, seed = 0)`

Integer lattice coordinates are mixed with JavaScript signed 32-bit bitwise ops and `Math.imul`: multipliers `374761393` (x), `668265263` (y), `1274126177` (z), `1597334677` (seed); then `h = imul(h ^ (h >>> 13), 1274126177)`; output `((h ^ (h >>> 16)) >>> 0) / 4294967296` in `[0, 1)`. These constants are part of the procedural identity contract.

### `noise(x, y, z, seed)`

Trilinearly interpolated 3D **value noise**: floor cell indices, `smooth(t) = t²(3 − 2t)` per axis, hash the 8 corners, interpolate X→Y→Z, map to `[-1, 1)`. It is not Perlin gradient noise, simplex noise, tectonics, or a fluid solver.

### `fbm(d, f, seed, n = 4)`

```text
value = Σ_{i=0}^{n-1} (0.54 × 0.5^i) × noise(d[0]·F_i, d[1]·F_i, d[2]·F_i, seed + 1013·i)
F_0 = f,  F_{i+1} = F_i × 2.07
```

The sum is not normalised by accumulated amplitude. Frequency multiplies the unit-direction vector, so feature size is tied to the 100 km sphere.

## 3. Cube-sphere addressing and tile math

`faceDirection(face, u, v)` normalizes one of six cube-face vectors:

| Face | Cube face | Vector |
|---:|---|---|
| 0 | +X | `(1, v, −u)` |
| 1 | −X | `(−1, v, u)` |
| 2 | +Y | `(u, 1, −v)` |
| 3 | −Y | `(u, −1, v)` |
| 4 | +Z | `(u, v, 1)` |
| 5 | −Z | `(−u, v, −1)` |

`faceUV(face, d)` inverts a face projection when the direction lies in that face's hemisphere (returns `null` otherwise). `faceIndex(d)` returns the dominant-axis face, with ties resolved in face-index order (deterministic). `tileBounds(level, x, y)` gives `size = 2 / 2^level`, `u = x·size − 1`, `v = y·size − 1`. The cube projection is not equal-area; area/spacing vary across a face.

## 4. Generator 2 baked grid (`grid.mjs`)

### 4.1 Grid topology

- Six cube faces × `n` cells per edge → `S = n + 1` vertices per edge, `total = 6·S²` vertices.
- Vertex index: `face·S² + j·S + i`; `u = −1 + 2i/n`, `v = −1 + 2j/n`, direction `faceDirection(face, u, v)`.
- Duplicate cube-edge/corner vertices are grouped by a direction key rounded to 1e-7; `syncDuplicateVertices(n, ...arrays)` copies the lowest-index member's value to every duplicate so shared physical vertices are bit-identical across faces.
- `buildNeighbors(n)` produces an 8-neighbour table with fixed offset order `[(-1,-1), (0,-1), (1,-1), (-1,0), (1,0), (-1,1), (0,1), (1,1)]` and distance multipliers `[√2, 1, √2, 1, 1, √2, 1, √2]`. Interior steps are direct; steps leaving a face fold across the cube edge using an empirically derived edge table (`edgeTable()`), landing one cell inside the adjacent face. Cube corners have only 6 distinct ring-1 physical neighbours, so duplicate folded slots are filled with an unused face copy of a neighbour so all 8 slots are distinct linear indices. Tables are cached per `n` (`neighborCache`).

### 4.2 Style presets and raw elevation

`generateGrid(seed, settings, options)` resolves `n` (default 128, clamped 16–192) and settings; `seed` must be finite, then `>>> 0`.

| Preset | `continentFreq` / `Amp` | `warpFreq` / `warpAmt` | `rollingFreq` / `Amp` | `ridgeFreq` / `Amp` | `beltFreq` / `beltLo` / `beltWidth` |
|---|---|---|---|---|---|
| `continents` | 2.1 / 5200 | 1.6 / 0.55 | 15 / 320 | 7.5 / 2900 | 2.3 / −0.02 / 0.34 |
| `archipelago` | 4.0 / 4400 | 2.4 / 0.42 | 17 / 260 | 9.0 / 1750 | 3.1 / 0.0 / 0.36 |
| `highlands` | 2.2 / 5400 | 1.7 / 0.50 | 14 / 450 | 7.0 / 3300 | 2.0 / −0.10 / 0.42 |

For each grid vertex direction `d` (`rawElevation`):

```text
wx = fbm(d, warpFreq, seed+501, 3) × warpAmt
wy = fbm(d, warpFreq, seed+502, 3) × warpAmt
wz = fbm(d, warpFreq, seed+503, 3) × warpAmt
dw = unit(d + (wx, wy, wz))
h  = fbm(dw, continentFreq, seed, 5) × continentAmp
   + fbm(d, rollingFreq, seed+48, 4) × rollingAmp
   + (1 − |fbm(dw, ridgeFreq, seed+216, 4)|)³ × ridgeAmp × belt
belt = smooth((fbm(dw, beltFreq, seed+11, 3) − beltLo) / beltWidth)
```

Each vertex carries an area weight `w = (1 + u² + v²)^(−3/2)`.

### 4.3 Land calibration and erosion

1. **Calibrate land share:** `calibrateLand` binary-searches a constant height shift (56 iterations over ±15000 m) so the weighted share of vertices with `elev > 0` equals `settings.landFraction`, then adds that shift and clamps every vertex to `[−4200, 5600]`. Only the datum moves; terrain shape is preserved.
2. **Thermal erosion:** 8 synchronous passes over 8-neighbour links. Talus slope `0.06` rise/run with nominal cell size `2·RADIUS/n` (1562.5 m at n=128); a link moves `excess × (0.4 / 8)` where `excess = h_i − h_j − talus·cellSize·distMult[k]`; deltas accumulate and are applied together, clamped to `[−4200, 5600]`; duplicate vertices are synchronised after each pass.
3. **Recalibrate land share** (sediment transport moves coasts; restore the requested share without changing shape).

### 4.4 Priority-flood hydrology, stream-power carving, lakes and rivers

`floodAndFlow(elev, n, nbTable)`:

- All ocean cells (`elev <= 0`) are seed outlets of a min-heap priority flood keyed by filled height then index. If there are no ocean cells, the single lowest cell is the outlet.
- Priority-Flood fills depressions: an unvisited neighbour gets `filled = max(elev, current_filled + 1e-3)`.
- Downstream is the steepest positive descent `(filled[i] − filled[j]) / distMult[k]` on the filled surface; ocean cells have no downstream.
- Flow accumulation starts at 1 per land cell (`elev > 0`), processed from high to low filled height; each cell adds its accumulation to its downstream cell if that cell is land. Duplicates synced.

Generation then runs:

1. **Two rounds of stream-power carving** (`CARVE_ROUNDS = 2`): run `floodAndFlow`; each land cell with `accum > 1` loses `min(40, 0.45 × accum^0.45)` metres; clamp and sync duplicates.
2. **Recalibrate land share once more** (channel incision lowers land slightly).
3. **Final flood/flow** and water assignment per cell (only for land cells `elev > 0`):
   - **Lake:** if `filled − elev >= 0.3` (`LAKE_MIN_DEPTH`, chosen to survive 0.25 m quantisation), the lake surface is the flat flood level `filled`; if the bed is deeper than `LAKE_MAX_DEPTH = 220`, the bed is raised to `level − 220`; `water = level`. Counted in `lakeCells`.
   - **River:** otherwise, if `accum >= 50` (`RIVER_MIN`) and `elev > 0.9`: channel depth `clamp(0.8 + 0.4·log2(accum / 50), 0.6, 6)` metres; `water = bank − 0.1` where `bank` is the pre-carve elevation; `elev = max(bank − channel, 0.2)`. Counted in `riverCells`.
   - Otherwise `water = NO_WATER` (`-99999`).
4. Sync duplicates, clamp to `[−4200, 5600]`, and return `{ n, elevation: Float32Array, water: Float32Array, stats: { landFraction, lakeCells, riverCells, maxElevation } }`.

In the local Node tests, default n=128 generation completed in roughly 275–375 ms and the serialized payload stayed around 520 KB (timing varies by machine; the tests only assert generous upper bounds: generate under 5 s, payload under 700 KB).

### 4.5 Grid encoding (`u16q`)

`encodeGrid({ n, elev, water })` returns:

```json
{
  "n": 128,
  "encoding": "u16q",
  "scale": 0.25,
  "offset": -4200,
  "elevation": "<base64>",
  "water": "<base64>"
}
```

- Each buffer has `6·(n+1)²` **little-endian uint16** codes → `12·(n+1)²` bytes → base64. Value = `code × 0.25 − 4200`.
- Elevation codes are clamped to `0…65534`. Water code `65535` means **no inland water**; any other water code decodes to `code × 0.25 − 4200`.
- `decodeGrid(encoded)` validates `n` integer 16–192, exact `encoding/scale/offset`, base64 strings whose decoded byte lengths equal `12·(n+1)²`, and rejects elevation code `65535` (throws `Invalid terrain grid.`). Returns `{ n, elev: Float32Array, water: Float32Array }` with `water = NO_WATER` for code 65535.
- For n=128 each base64 string is 266,256 characters; the pretty-printed `examples/generated-world.planet.json` is 532,877 bytes.

### 4.6 Sampling (`sampleGrid`)

`sampleGrid(grid, d)` finds the dominant cube face (`faceIndex`), projects to `(u,v)` (`faceUV`), scales to grid coordinates `x = (u+1)·n/2`, `y = (v+1)·n/2`, clamps the cell, and bilinearly interpolates the four corners (`face·S² + j0·S + i0` etc.).

- `elev` is the bilinear interpolation of terrain heights.
- **Water surface reconstruction:** wet corner weights (water `> -90000` and bilinear weight `> 0`) contribute their stored water level; dry corners contribute their own terrain elevation. If any weighted corner is wet, `water` is the weighted average of those values; otherwise `water = NO_WATER`. This makes lake/river edges smooth level sets inside grid cells rather than whole-cell squares, and the reconstructed level meets the ground at dry shores. Because corners are shared across faces via duplicate synchronisation, sampling is continuous across face edges and cube corners.
- Returns `{ elev, water }`.

## 5. Generator 2 evaluation (`gen2.mjs`)

### 5.1 Base terrain and detail

Given compiled world and unit direction `d`:

- If `_grid` exists: `g = sampleGrid(grid, d)`, `elevBase = g.elev`, `wetLevel = g.water`.
- Blank-ocean canvas (no grid): `elevBase = −680 + fbm(d, 15, seed+48, 4) × 100`, `wetLevel = NO_WATER`.

```text
landFactor = smooth((elevBase + 120) / 900)
mountain   = clamp(elevBase / 3200, 0, 1)
hills      = fbm(d, 48, seed+707, 3)
crags      = clamp(1 - |hills| × 2.35, 0, 1)            // ridged crests from the same sample
detailMid  = (hills × (5 + 15·mountain) + (crags - 0.38) × (3 + 48·mountain)) × landFactor
rough      = fbm(d, 410, seed+608, 3) × 21 × (0.35 + 0.65·landFactor)
           + fbm(d, 3200, seed+718, 2) × 3.2
```

The `crags` term adds sharper peaks, ridges and gullies on high ground (v0.4.0 relief pass) without an additional noise lookup; lowlands keep gentle rolling detail.

Inland-water damping: if any wet corner exists (`hasWet`), `wetBaseDepth = wetLevel − elevBase` and `waterDamp = 1 − 0.9·smooth(wetBaseDepth / 2.4)`, otherwise `waterDamp = 1`:

```text
h = elevBase + (detailMid + rough) × waterDamp
```

This calms procedural detail over water and shallow lake beds so carved channels stay submerged, while the water outline follows the smooth reconstructed level.

### 5.2 Stamps and the spatial stroke index

Each saved dab `{ tool, d: [x,y,z], r, s }` uses the same spherical falloff as v1 (`edge = cos(r / RADIUS)`, `a = smooth((dot(d, s.d) − edge) / (1 − edge)) × s`, ignored when `dot <= edge`).

**Spatial index (`gen2.mjs`):** the six cube faces are divided into 4×4 buckets (96 total). For each bucket, the centre direction and conservative angular radius (largest centre-to-corner angle + 1e-9) are precomputed. A stroke is registered in every bucket whose centre is within `stroke radius + bucket radius`; lookup uses `faceIndex(d)` + `faceUV(d)` to select one bucket. Strokes are pushed in original save order, so applicable strokes are visited in original order and the result is identical to naive evaluation (verified by tests, including 1,600 strokes). A manually stripped `_strokeBuckets` (set to null) falls back to scanning all strokes.

Tools (applied in saved order, `rolling`/`ridge` computed lazily only when a land or ocean dab actually applies):

| Tool | Operation |
|---|---|
| `land` | `h = mix(h, max(h, sea + 360 + rolling×420 + ridge×1250), a)`, with `rolling = fbm(d, 15, seed+48, 4)`, `ridge = (1 − |fbm(d, 9, seed+216, 4)|)³ × max(0, fbm(d, 4.6, seed+11, 3) + 0.22)` |
| `ocean` | `h = mix(h, min(h, sea − 420 + rolling×85), a)` |
| `raise` | `h += a × 850` |
| `lower` | `h −= a × 850` |
| `forest`, `grass`, `desert`, `snow` | if `a > BIOME_THRESHOLD` (0.05), record `override = tool`, `weight = a`; later eligible dabs replace earlier ones |

After all strokes, `h = clamp(h, −4200, 6200)`. Land and ocean targets are relative to the current `world.sea` (fixing the v1 absolute-target quirk).

**Inland water present at `d`:** `hasWet && h < wetLevel − 0.03` sets `inlandWater = wetLevel`; otherwise `NO_WATER`. Strokes that raise terrain to/above the wet level locally remove the water. Then:

```text
water   = max(sea, inlandWater when present, else −Infinity)
surface = max(h, water)
```

`water` is the column's water surface (sea level on dry land above sea, sea level over ocean, or the lake/river level), not "h or water". Rendering/colour checks `f.water > f.h` to detect flooded columns.

### 5.3 Climate

`lat = |d.y|`:

```text
temperature = clamp(0.98 − lat^1.3 × 1.0 − max(h − sea, 0) / 7600
                    + fbm(d, 4.5, seed+34, 3) × 0.13, 0, 1)

east        = unit(cross((0,1,0), d))  ≈ unit(d[2], 0, −d[0]);
              falls back to (1,0,0) when hypot(d[2], d[0]) < 0.08 (near poles)
upwind      = unit(d − east × 0.07)
rainShadow  = clamp((elevBase − sampleGrid(grid, upwind).elev) / 1400, −0.18, 0.36)
              (0 when there is no grid)
moisture    = clamp(0.12 + fbm(d, 3.4, seed+990, 4) × 0.9
                    + 0.30 × cos(lat × π × 2.5) − rainShadow, −1, 1)
```

These are dimensionless artistic controls (not °C or rainfall). They give cold poles and high altitudes, subtropical dry bands, temperate/tropical moisture, and a simplified east-to-west prevailing-wind rain shadow.

### 5.4 Continuous biome weights and classification

`landWeights(temperature, moisture)` returns non-negative weights for the six land biomes:

```text
polar   = 1 − smooth((temperature − 0.04) / 0.085)
cold    = 1 − smooth((temperature − 0.16) / 0.13)
open    = (1 − polar)(1 − cold)
warm    = 1 − cold
arid    = 1 − smooth((moisture + 0.36) / 0.36)
humid   = smooth((moisture − 0.03) / 0.24)
hot     = smooth((temperature − 0.46) / 0.22)
tropical= smooth((temperature − 0.72) / 0.16)

desertFactor = arid × (1 − 0.7·tropical)
wSnow    = polar
wTundra  = (1 − polar)·cold
wDesert  = open·desertFactor
wForest  = open·(1 − desertFactor)·humid
dryOpen  = open·(1 − desertFactor)·(1 − humid)
wSavanna = dryOpen·hot
wGrass   = dryOpen·(1 − hot) + (open + wTundra)·1e-6 + warm·1e-9
```

`strongestBiome` picks the first maximum in `LAND_BIOMES` order `['forest','grass','desert','snow','tundra','savanna']` (ties keep the earlier entry).

Classification order in `fieldV2`:

1. `h < sea` → `ocean`
2. inland water present and `inlandWater > h` → `lake`
3. `h − sea < 24` → `shore`
4. otherwise `strongestBiome(landWeights(temperature, moisture))`
5. **biome paint override:** if an eligible biome dab was recorded (`a > 0.05`, later dab replaces earlier) and `h > sea + 28` and the biome is not `ocean` or `lake`, set `biome = override`. There is only one threshold (0.05) and no second weight gate; the 24–28 m shore band and submerged/inland-water samples cannot be overridden.

Returned generator-2 sample:

```text
{ h, surface: max(h, water), biome, temperature, moisture, rough, water }
```

Generator-1 samples keep exactly the old six-key shape `{ h, surface, biome, temperature, moisture, rough }` (no `water`).

### 5.5 Terrain colours (`terrainColorV2`)

`sRGB` palette bytes converted with the standard transfer curve (`PALETTE` in `gen2.mjs`):

| Key | sRGB bytes | Notes |
|---|---|---|
| `deep` | `(8,32,58)` | ocean |
| `mid` | `(14,72,108)` | ocean / lake |
| `shallow` | `(34,132,142)` | ocean / lake |
| `shoal` | `(112,176,160)` | shoreline/lake tint |
| `sand` | `(198,176,128)` | shore fringe |
| `forest` | `(30,78,42)` | dense forest |
| `grass` | `(94,142,70)` | grass |
| `desert` | `(192,146,90)` | (v1 used 191,142,77) |
| `snow` | `(224,234,238)` | snow |
| `rock` | `(112,104,96)` | high ground |
| `tundra` | `(132,142,124)` | tundra |
| `savanna` | `(152,150,88)` | savanna |
| `sparse` | `(112,136,78)` | sparse forest tone |

- **Flooded samples (`f.water > f.h`):**
  - Ocean (`f.water <= sea + 1e-9`): `depth = f.water − h`, `q = clamp(depth/800, 0, 1)`; `low = mix(shoal, shallow, smooth(depth/18))`; `q < 0.35` blends `low → mid`, otherwise `mid → deep`.
  - Lakes/rivers: `q = clamp(depth/110, 0, 1)`; `low = mix(shoal, shallow, smooth(depth/5))`; `c = mix(low, mid, q)`.
- **Land (`landTones` + `terrainColorV2`):** normalize the six `landWeights` and blend density-varied biome tones: `forestTone = mix(sparse, forest, 0.35 + 0.65·density)`, `grassTone = mix(grass, savanna, 0.30·dryPatch·(0.5 + 0.5·density))`, `savannaTone = mix(savanna, desert, 0.35·smooth((density − 0.45)/0.4))`, `desertTone = mix(desert, sand, 0.24·smooth((density − 0.5)/0.4))`, `tundraTone = mix(tundra, rock, 0.28·(1 − density))`, where `dryPatch = 1 − smooth((moisture − 0.03)/0.24)`. Then:
  - shore fringe: `shoreBlend = 1 − smooth((hRel − 8)/62)` blends toward `sand` by `shoreBlend × 0.82` (`hRel = h − sea`);
  - rock: `rock = clamp((hRel − 1100)/1900, 0, 0.86)` blends toward `rockTone` by `rock × (1 − 0.55·snowShare)`, where `rockTone` mixes `rock × 0.78` and `rock × 1.18` by a smooth strata sine of temperature/moisture/density;
  - high snow: `snowNoise = clamp((density − 0.62) × 2.2, −1, 1)` shifts the snow line; blend toward `snow` by `smooth((hRel − 2450 + snowNoise × 500)/1300)`.
- **Detail shading (all samples):** multiply RGB by `1 + fbm(d, 80, seed+309, 3) × 0.35 + rough × 0.003`, clamp to `[0, 1]`.

The GPU material used for generator-2 terrain reuses these weights/palette rules per fragment (see [05-RENDERING-AND-CAMERAS.md](05-RENDERING-AND-CAMERAS.md)) and adds render-only slope shading (steep faces expose stratified rock; snow settles on gentler high ground; water gets smoother roughness for sun glints) using the `aSlope` attribute; generator-1 terrain stays vertex-coloured with the legacy palette.

### 5.6 Trees, canopy density and ground props (generator 2)

`treeDensity(seed, d) = clamp(0.62 + fbm(d, 22, seed + 140, 3) × 1.4, 0.1, 1)` — low-frequency canopy density used both for tree occupancy and forest colour.

`treeAtV2(compiled, face, x, y, grid = 16384)` uses the same permanent per-face 16,384² candidate lattice and jitter as v1:

```text
a = hash(x,y,face, seed+101); b = hash(x,y,face, seed+102)
u = -1 + 2(x + 0.1 + 0.8a)/grid; v = -1 + 2(y + 0.1 + 0.8b)/grid
d = faceDirection(face, u, v)
f = fieldV2(compiled, d)
```

Rejected unless `f.biome === 'forest'`, `f.h >= sea + 35` (code rejects `f.h < sea + 35`), `f.water <= f.h + 0.01` (no inland water), and `hash(x,y,face, seed+103) <= 0.85 × treeDensity(seed, d)`. Accepted candidates return `{ id: "face:x:y", d, h: f.h, size: 3.5 + hash(..., seed+104) × 7, shade: hash(..., seed+105), kind }`, where `kind` is chosen by climate: `fir` when `warmth = (f.temperature − 0.36) + (f.moisture − 0.04) × 0.35 + (hash(..., seed+106) − 0.5) × 0.16 <= 0`; otherwise `pine` in warm, drier forest (`f.moisture < 0.07 && f.temperature > 0.5`) and `broadleaf` in the remaining mild/wet forest. The worker tree-patch record keeps `{d,h,size,shade,kind}` and the renderer uses the kind to choose its procedural `fir`, `pine` or `broadleaf` asset; generator-1 `treeAt` output is unchanged (no `kind`; worker patches normalise it to `fir`).

At `grid = 16384` the nominal cube-plane cell size is about 12.2 m; surface spacing varies with projection. Occupancy varies with forest biome and canopy density (0.1–1).

**Ground props (`cellScatterV2`):** the same single field sample per lattice cell also drives deterministic boulders and shrubs on cells that do not grow a tree (so scattering costs no extra `field()` evaluations). On land (`h > sea + 4`, not ocean/lake): a rock appears when `hash(x,y,face, seed+201) < rockChance` (0.075 on shore/snow/tundra/desert, 0.045 on grass/savanna, 0.018 in forest, otherwise 0.028) with `size = 0.8 + hash(..., seed+202) × 2.6`, `shade = hash(..., seed+203)`; otherwise a bush appears when `hash(..., seed+204) < bushChance × (0.5 + 0.7·treeDensity(seed,d))` (0.14 forest, 0.09 grass/savanna, 0.04 tundra) with `size = 0.9 + hash(..., seed+205) × 1.5`, `shade = hash(..., seed+206)`. `world.scatterAt(compiled, face, x, y, grid)` returns `{ tree, rock, bush }`; worker patches return `{ trees, rocks, bushes, count }` with props shaped `{ d, h, size, shade }`. Generator 1 returns empty prop lists.

## 6. Generator 1 — preserved legacy recipe (`v1.mjs`, locked)

`v1.mjs` is the exact original evaluator kept bit-for-bit compatible (validated by `tests/v1-golden.test.mjs` against `tests/v1-golden.json` for field, colour, and tree cells). Do not edit its semantics.

- Base: `continent = fbm(d, 2.65, seed, 5)`, `rolling = fbm(d, 15, seed+48, 4)`, `ridge = (1 − |fbm(d, 9, seed+216, 4)|)³ × max(0, fbm(d, 4.6, seed+11, 3) + 0.22)`.
  - `generated`: `h = (continent + 0.035)×3800 + rolling×350 + ridge×1900`
  - blank ocean: `h = −680 + rolling×100`
- Strokes in saved order: `land` → `mix(h, max(h, 360 + rolling×420 + ridge×1250), a)`; `ocean` → `mix(h, min(h, −420 + rolling×85), a)`; `raise`/`lower` ±`a×850` (note targets are absolute, not sea-relative); biome tools record override when `a > 0.20`.
- `rough = fbm(d, 410, seed+608, 3)×19 + fbm(d, 3200, seed+718, 2)×2.8` is added **after** strokes; `h = clamp(h + rough, −4200, 6200)`.
- Climate: `temperature = 1 − |d.y|×0.88 − max(h,0)/4600 + fbm(d, 5, seed+34, 3)×0.16`; `moisture = fbm(d, 6.4, seed+990, 4) + 0.12`.
- Biomes: `h < sea` ocean; `h − sea < 28` shore; `temperature < 0.18` snow; `moisture < −0.12 && temperature > 0.46` desert; `moisture > 0.025` forest; else grass. Override applied only if `h > sea + 28 && weight > 0.22` (the old double-threshold quirk, LP-08, is intentionally preserved for generator 1).
- Colour palette: deep(10,36,57), mid(17,73,101), shallow(38,127,132), sand(182,158,106), forest(38,82,43), grass(105,144,72), desert(191,142,77), snow(210,226,231), rock(113,109,101); rock blend above 1100 m, snow blend above 2300 m (absolute height, not sea-relative); same detail multiplier formula.
- Trees: `treeAt` accepts only forest biome, `h >= sea + 35`, and `hash(x,y,face, seed+103) <= 0.76` (no canopy density, no inland water check).
- `compileWorld` v1 computes `edge` only; `field` returns the six-key sample.

Legacy files (format v1) are accepted by `validateWorld` and canonicalised to a format-v2 record with `generator: 1`, default `settings`, `grid: null`. The generator-1 recipe is then evaluated unchanged (except that imported near-unit brush directions are normalized — see below).

## 7. UI stroke sampling

`game.mjs` `addDab()` interpolates along the sphere between successive pointer hits: spacing step `0.21 × brushRadius / RADIUS` radians; if the angular gap between the last dab and the new hit is larger than one step, it inserts `ceil(angle / step)` dabs via great-circle `slerpDirection(last.d, hit, i/total)`, with the last dab exactly at the hit. The total saved dabs are capped at `MAX_STROKES = 1600`; dabs beyond the cap are skipped. One pointer drag commits as one undoable world replacement (and its dabs are passed as `dirtyCaps` to the terrain manager).

## 8. Compatibility rules

- **Generator 1 is frozen.** Its noise constants, brush interpretation, thresholds, palette, and tree rule must not change; `tests/v1-golden.test.mjs` guards this.
- **Format version vs generator vs app version.** `version` is the file-format version (now 2); `generator` selects the recipe (1 legacy, 2 grid); `package.json` version (0.5.0) is the application release. They are independent.
- **Generator 2 worlds bake only the coarse geography.** The saved grid pins the n×n cube-sphere terrain and water (so grid generation changes only affect newly generated worlds), but the sampled world still depends on the current generator-2 detail noise, stroke interpretation, climate formulas, colour, and tree rules. Changing those semantics is a generator change: bump the generator or format and provide migration/compatibility tests.
- **Import normalises directions.** `validateWorld` uses `normalizeDirection`: a direction whose length is within 1e-9 of 1 is kept bit-identical (protecting existing v1 golden worlds); any other accepted length in `[0.9, 1.1]` is normalized. This applies to both formats and fixes LP-09.
- **Never silently reinterpret old worlds.** Preserve the 100 km radius, metre coordinates, cube-face mapping, and hash constants. Add migrations explicitly.

## 9. Notes and known discrepancies

- The design document mentions a `h = min(h, water − 0.4)` clamp before classification for inland water; the implemented code instead keeps the carved terrain height as `h` and derives `surface`/`water` from `wetLevel` when `h < wetLevel − 0.03`. The tests assert smooth shore reconstruction and lake rendering; treat the implemented equations above as authoritative.
- The design document's climate constants were stated as tunable targets; the implemented constants are those listed in §5.3.
- Palette keys are independent from v1 (legacy v1 goldens pin the old bytes); v0.4.0 refreshed the generator-2 palette values listed in §5.5 and added density-varied biome tones. **v0.5.0 adds bird flight only** — no generator-1/2 formula, grid encoding, palette, tree/scatter rule, save format or seed identity changed; flight consumes `field(compiled, direction).surface` read-only through `birdSurface()` in `game.mjs` and never feeds back into compiled geography.
- Generator-2 biome override requires `h > sea + 28`; `shore` covers `h − sea < 24`, leaving a 24–28 m coastal band that cannot be biome-painted (same `+28` gate as v1, but with a single 0.05 strength threshold instead of the old 0.20/0.22 pair).
- UI land slider exposes 10–80% while the format and `normalizeSettings` accept 0.05–0.9; the UI clamps imported/generated settings into its 10–80 display range.
