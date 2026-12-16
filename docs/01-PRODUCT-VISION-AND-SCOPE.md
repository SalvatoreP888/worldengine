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
| Saving | Explicit requirement | Protect existing v1 saves through generator 1 and canonical v2 migration |
| Accepted prototype direction | User called it a solid prototype | Build on the delivered behavior and styling |
| World generation v2 | User asked for control/correctness, richer geography, and a living terrain engine (design doc: `docs/superpowers/specs/2026-12-15-world-generation-v2-design.md`) | Keep the v2 format, generator 1 legacy evaluator, and generator 2 grid recipe stable; version any later semantic change |

No repo URL, distribution storefront, business model, multiplayer requirement, operating-system support matrix, target GPU, or delivery date was confirmed for this game. Avoid inventing those requirements. “Downloadable PC” does not establish that a Windows installer has already been produced or tested.

## Scale

The code's base spherical radius is 100000 m. Using `4πr²` and `2πr`, this implies approximately 125663.7 km² of total surface and 628.3 km of circumference. These are geometric dimensions, including ocean, not evidence of unique content or continuously simulated surface area.

`world.radius` in the save format is required to equal the fixed runtime constant. It is not currently a user-selectable world-size feature. Heights and sea level are offsets from that base sphere. A future size setting affects coordinate conventions, cell density, brush footprint, gravity assumptions, and save compatibility; it deserves explicit design work.

The generator 2 baked grid adds one resolution choice per world: `grid.n` (cells per cube-face edge). The contract accepts 16–192 with a default of 128; the game UI always generates at 128. At n=128 the nominal cube-face cell spacing is `2 × 100000 / 128 = 1562.5 m` (varying slightly on the sphere), which bounds how finely rivers and lakes can be represented.

## Implemented versus intended (v0.5.0 / world generation v2 + bird flight)

| System | Current implementation | Later goal |
|---|---|---|
| World shape | Cube-sphere patch geometry with canonical radial sampling; one fixed 100 km radius | Smooth, robust orbit-to-surface terrain at sustained speeds |
| Generation | Generator 2: baked cube-sphere elevation + water grid (n=128 default) with calibrated land fraction, domain-warped continents, clustered mountain belts, thermal erosion, priority-flood hydrology, stream-power carving, lakes and rivers; **seed**, **land %** (10–80% UI, 0.05–0.9 contract), and **style** (continents/archipelago/highlands) controls; Random seed. Generator 1 preserves the original recipe through `src/v1.mjs` | Local regeneration, protected regions, non-default grid resolutions in UI, world-size options |
| Creation | Ocean canvas; seeded generation; eight brushes (`land`, `ocean`, `raise`, `lower`, `forest`, `grass`, `desert`, `snow`) with great-circle interpolation along fast drags | Richer geographic tools, layered editing, dynamic hydrology from painted land |
| Terrain edits | Ordered spherical dabs committed on pointer release; sea-relative Land/Ocean targets; single 0.05 biome threshold; spatial stroke bucket index; selective tile reuse through dirty caps | Paint previews, hydrology that responds to paint (new rivers/lakes from edits) |
| Biomes | Generator 2: six continuous-weight land biomes (`forest`, `grass`, `desert`, `snow`, `tundra`, `savanna`) plus `shore`, `ocean`, `lake`; latitude moisture bands, temperature lapse, simplified rain shadow; blended land palette and inland-water colours. Generator 1 keeps four categorical biomes and old thresholds | Ecological simulation, wetness/drainage-driven biome variation, more climate nuance |
| Vegetation | Stable cell-keyed procedural near-field vegetation with canopy-density variation (`treeDensity`) matching forest colour; generator 2 picks climate-driven `fir` / `pine` / `broadleaf` species with distinct multi-part low-poly models and scatters boulders and shrubs on non-tree cells; excluded from inland water. Generator 1 keeps the original 0.76 occupancy rule and tree look | Distant canopy LOD/impostors, wind/animation, persistent individual changes |
| God mode | Orbit, zoom, paint, sea level, sun angle, seed/land/style controls, Generate, Random, Blank ocean | Advanced inspection, bookmarks, staged environmental tools |
| Exploration | God orbit + height-following survey camera + **Bird mode**: procedural Three.js raptor with force-based glide/flap/tuck/dive/bank/stall physics, chase camera, HUD, mobile touch pad, ocean/terrain splash + auto-relaunch | Landing/perching, optional wind/thermals, then grounded quadruped movement |
| Collision | Survey camera follows sampled terrain/water surface; bird physics samples `field.surface` once per frame, snaps to 1.2 m clearance and triggers impact/relaunch (no tree or rigid-body collision) | Triangle-accurate landing and collision with nearby obstacles |
| Persistence | Format **version 2** JSON; localStorage key `living-planet-world-v2` with fallback read of `living-planet-world-v1`; corrupt saves copied to `…-backup` with a visible toast; one manual slot; JSON import/export; 2.5 MB import limit | Autosave, recovery rotation, world slots, player state, bookmarks, further migrations |
| Generation execution | Generator 2 baking runs synchronously on the main thread behind a loading overlay; terrain tile meshing and tree patch computation run in module Web Workers with revision tags, pending→active swap, and dirty-cap reuse; main-thread fallback if workers fail | Background world baking, cancellation UI, measured hardware budgets |
| Distribution | Local browser source and standalone builder (multi-module + worker bundle support) | Tested downloadable PC package |
| Ecosystems | No active ecology simulation | Optional local and regional systems after the core journey works |

The scope matrix is grounded in `project/src/` (`core.mjs`, `v1.mjs`, `grid.mjs`, `gen2.mjs`, `world.mjs`, `terrain-core.mjs`, `terrain.worker.mjs`, `terrain.mjs`, `game.mjs`), `project/index.html`, `project/package.json`, and schemas under `schemas/`. A planned feature is not implemented merely because a previous assistant listed it in a roadmap.

## Explicitly still future (not in v0.5.0)

- Walking quadruped, bird landing/perching, and any creature beyond the procedural flying raptor.
- General physics engine, rigid-body collision, triangle-accurate landing, or tree/talon collision (bird flight covers terrain/water clearance + impact only).
- Weather, thermals, ridge lift, or flocking.
- Desktop packaging/installer (Electron or otherwise) and platform support promises.
- Dynamic hydrology from painted strokes: rivers and lakes come only from the baked generated grid. Paint can raise/sink terrain that covers or exposes baked water, but it cannot create a new river network.
- Dynamic weather, climate change, or erosion applied to edits at runtime (erosion and flow accumulation are generation-time only).
- Autosave, multiple named slots, cloud saves, bookmarks, persistent camera/player state, or multi-tab conflict handling.
- Simplex/Perlin gradient noise or tectonics simulation; the noise primitive remains trilinearly interpolated value noise (`hash`/`noise`/`fbm`).
- TypeScript, Vite, React, WebGPU, Rapier, or a desktop runtime. The project remains vanilla ES modules with Three.js 0.160.1.

## Visual intent

Use `references/Original-Planet-Visual.png` as mood: green organic landmasses, dark ocean, irregular coasts, atmospheric rim, and forests that feel part of the world. Keep the prototype's compact dark tool panel and mostly unobstructed globe. Ground-level exploration should remain readable and pleasant.

At the actual scale, forest coverage can represent the forest from orbit. Individual trees retain physical size and stable positions when approached. The reference's apparent orbital tree sizes are an artistic cue, not a requirement to enlarge trees with zoom.

## Player loop and priorities

The loop is paint/generate, inspect in God view, descend in survey, launch Bird mode to fly through the landscape with real gliding/flapping physics, modify, save/export, and return. Bird flight (v0.5.0) is delivered; landing/perching and a grounded walking animal are the next player-facing expansions. Both must use the same world and must handle terrain readiness at transitions.

Prioritize the following, in order of dependency:

1. Reproducible launch and truthful evidence of rendering and performance.
2. Terrain continuity, camera/ground agreement, stable editing, and save reliability (world generation v2 addressed parts of this; collision and LOD polish remain).
3. Bird flight tuning on real hardware, safe landing/perching, and optional weather/thermals.
4. Walking-animal collision and movement.
5. Additional terrain/biome variety and creative tools beyond the delivered v2 generator.
6. Optional caves, weather, dynamic hydrology, and regional ecological experiments.

The initial experience does not require combat, hunger, crafting economies, civilizations, multiplayer, or a whole-planet food web. Those are unconfirmed expansions and can obscure the central creation/exploration work.

## What the user's approval means

The user likes the prototype and wants it preserved for continuation. That establishes a design baseline. It does not establish a measured frame-rate target, proof of every cube-face edge, lossless saving under all failure conditions, or compatibility with every browser/GPU. The v2 automated playthrough and unit tests are evidence for the scenarios they cover, on software WebGL where noted — not a hardware benchmark or release certification.

The next agent should combine that positive feedback with the package's exact code and verification record. Make improvements concrete and reviewable, while keeping the creator-to-explorer experience recognizable.
