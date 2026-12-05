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
