# Living Planet — Game Design and Development Plan

**Planning version 1.0 · December 5, 2026**  
**For:** Sal  
**Confirmed platform:** Downloadable PC game  
**Working description:** A world-creation sandbox in which the planet you paint is the same planet you explore.

This document is a design and engineering blueprint. It does not represent an implemented or performance-tested game. Suggested sizes, controls, species, and engine choices below are recommendations unless marked as confirmed.

## 1. The game we are making

Start above a blank ocean-covered planet. Paint continents and islands, cut channels and ocean basins, raise mountains, and choose where forests and other biomes belong. Procedural generation supplies the natural detail around those decisions. Pick a place from orbit, descend into it as a bird, land, and explore as a walking animal. Return to God mode, change the landscape, and visit the result. Save the world and come back to the same place later.

The central promise is:

> I painted that mountain. Now I can stand on it.

The planet has one geographic identity across every view. Coastlines, mountain ridges, forest boundaries, local objects, and authored changes remain consistent when the camera changes altitude, an area unloads, or a save is reopened.

The initial experience is creative, peaceful, and self-directed. Creation, movement, discovery, and experimentation supply the play loop. Combat, hunger, resource grinding, civilization management, and multiplayer are separate future design decisions.

### Decision register

| Decision | Current direction | Status |
|---|---|---|
| Delivery | Downloadable PC game | Confirmed by user |
| Initial operating system | Windows desktop | Planning assumption; other desktop platforms can follow |
| Engine | Unreal Engine 5, with C++ for the planet core | Recommended; validate in the terrain proof |
| Visual direction | Stylized naturalism, based on the supplied globe image | Recommended interpretation of the reference |
| Initial mode | Single-player creative sandbox | Recommended scope |
| Exploration forms | One hawk-like bird and one fox-like animal | Proposed defaults |
| Initial planet test size | 250 km radius | Engineering/design target, not a measured capability |
| Larger scale test | 1,000 km radius | Performance and quality gate |
| World persistence | Local saves, autosave, recovery snapshots, portable export | Core requirement |
| Initial terrain representation | Editable spherical surface heightfield | Recommended; volumetric caves deferred |

## 2. The player experience

### The first session

1. Create a named world. Show seed and size presets, with advanced settings collapsed.
2. Present a blank ocean planet and the prompt **Paint your first land**.
3. Let a broad brush stroke produce an island or continent, with immediate low-detail feedback.
4. Offer a ridge tool to draw a mountain chain and a forest brush to establish vegetation.
5. Apply procedural detail while preserving the authored coastline and mountain structure.
6. Choose a recognizable peak, bay, or forest edge and place a bookmark.
7. Enter bird mode above that location and fly toward the landmark.
8. Land and become the walking animal.
9. Save, with a thumbnail and the current position recorded.

The introduction should get the player from creation to exploration quickly. Exact onboarding duration is a playtest question. Include Skip guidance and avoid requiring a long world-generation settings form.

### Three modes that share one location

| Mode | Main experience | Actions | Camera and transition behavior |
|---|---|---|---|
| **God** | Shape and inspect the planet | Orbit, zoom, paint, sculpt, change sea level, adjust daylight, bookmark | Zooms out from the current position; keeps a marker at the exploration location |
| **Bird** | Travel through the landscape | Take off, flap, glide, bank, dive, land | Third-person chase camera with optional closer view; atmospheric flight |
| **Animal** | Explore the forest floor and terrain | Walk, run, turn, hop, inspect | Third-person follow camera with adjustable distance; grounded movement |

God mode supports planetary and space-scale travel. The bird remains an embodied atmospheric creature. A separate optional fast-travel setting can accelerate exploration without changing default natural flight handling.

A visible bird and quadruped matter: bodies, wing motion, footsteps, and camera height make the environment feel substantial. Technical placeholders are acceptable during the terrain proof. The first presentable slice should include bird flap/glide/bank and animal idle/walk/run animation.

### Mode-switch rules

- Switching to God mode preserves the geographic anchor and marks the previous form's location.
- God-to-exploration begins with a chosen destination and a preview of a valid arrival point.
- Animal-to-bird starts at the same location with a readable takeoff.
- Bird-to-animal requires a safe landing point with ready collision. Offer a landing action or target selection when still airborne.
- Over deep water, keep the current form and offer a land destination. Do not silently move the player to an unrelated continent.
- Preserve understandable heading and orientation through transitions, including near the poles.
- Allow reduced-motion transitions or immediate camera changes.
- Keep only one active transition; subsequent input changes or cancels its destination instead of stacking camera animations.

### Proposed keyboard and mouse controls

| Input | God mode | Bird mode | Animal mode |
|---|---|---|---|
| `1`, `2`, `3` | God, Bird, Animal selection | Same | Same |
| Left mouse | Paint or select | Contextual action | Contextual action |
| Right mouse / drag | Orbit or look | Look/steer, according to flight settings | Look |
| `W A S D` | Free-camera movement when enabled | Assisted forward/slow/bank controls | Move |
| Mouse wheel | Zoom; explicit alternate state for travel speed | Camera distance | Camera distance |
| `Space` | Camera ascent in free-camera mode | Flap / take off | Hop |
| `Shift` | Faster travel | Dive / tuck, subject to playtest | Run |
| `[` / `]` | Brush radius | — | — |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo | — | — |
| `M` | Bookmarks and map | Same | Same |
| `Esc` | Close panel, then pause | Pause | Pause |

These mappings are defaults to test, not a final flight model. All actions should be remappable. Include sensitivity, invert-look, camera distance, UI scaling, and reduced camera motion. Menus and text fields must take input ownership so painting or movement cannot continue underneath them.

## 3. World painting and god tools

### Authoring tools

| Tool | What the player means | World behavior | Delivery stage |
|---|---|---|---|
| Land | Put a continent or island here | Raise an authored land field, with controllable coastline softness | Milestone 1 |
| Ocean / channel | Put open water here | Lower terrain and connect visible water consistently | Milestone 2 |
| Raise / lower | Sculpt elevation | Change a selected region and its collision | Milestone 1 |
| Mountain ridge | Run a mountain range along this stroke | Generate a connected ridge and supporting foothills | Milestone 1 |
| Smooth / level | Soften or flatten an area | Apply a bounded terrain edit | Milestone 2 |
| Biome | Make this region forest, desert, grassland, or alpine | Apply an explicit biome override | Milestone 2 |
| Vegetation | Make this area denser or more open | Change persistent density/species rules | Basic forest paint in Milestone 1; full controls in Milestone 2 |
| Sea level | Raise or lower the oceans | Flood or expose existing terrain; update shoreline summaries | Milestone 2 |
| Daylight | Change the sun and atmosphere | Adjust world time and lighting | Milestone 2 |
| Naturalize selection | Add believable detail to this region | Preview a deterministic detail/erosion pass that respects locks | Milestone 3 |
| Weather | Try fog, rain, or a storm | Initially presentation and local effects | Milestone 3 |
| Meteor, fire, volcano | Transform a region dramatically | Persistent regional events with snapshot recovery | Milestone 4 |

The brush shows its footprint on the curved surface. Radius is expressed in world units and stays understandable as the camera zooms. Start with radius, strength, edge softness, and a detail amount. Keep specialized climate and generation settings in an advanced panel.

### Authorship has priority

Maintain separate authored layers for continental shape, elevation, biome overrides, and vegetation. Procedural detail fills unspecified information and refines what the player has drawn.

The player can lock a coastline or region. Naturalization previews its changes and explicitly commits them. A broad seed or global-climate change creates a recoverable snapshot before applying. Weather initially has no hidden authority to erode the player's mountain or replace a painted forest.

One brush stroke is one undoable action. Large strokes may render an immediate coarse preview while detailed terrain, vegetation, and collision update progressively. Save and undo operate on committed world revisions. A background generation job from an older revision cannot overwrite a newer edit.

## 4. Visual direction and interface

Use the reference image's organic coastlines, green land, dark teal water, soft cloud cover, and atmospheric edge as the mood. Build readable mountain silhouettes, layered forest canopies, clearings, beaches, and turquoise shallows. Ground-level lighting should remain legible even when the orbital view is moody.

True physical scale changes how the reference is interpreted. Individual ordinary trees will occupy too few pixels to remain readable from distant orbit. Forests therefore appear as canopy coverage, color, and shading at that distance. Descending reveals clusters, then individual trees in those same locations. Tree dimensions stay stable as the camera moves.

### Interface layout

In God mode, use a compact tool rail, one active-tool settings panel, a small world/save indicator, and mode controls. Bookmarks, detailed world settings, and the world library open on demand. Clouds can be hidden while editing to expose the surface.

During Bird and Animal exploration, collapse creation tools. Keep a small mode/status cluster and temporary navigation or control hints. Leave the center and lower-middle of the screen open for the landscape and avatar.

Use charcoal panels, warm pale text, restrained green/blue accents, simple icons, and a legible typeface. The UI should feel like part of a nature sandbox. Avoid surrounding the world with persistent equal-weight panels.

Sound should reinforce scale and form: wind during flight, leaves and footsteps under the canopy, surf at the coast, and quiet atmospheric ambience in God mode. Regional audio should follow the same biome identity as the visuals.

## 5. What “massive” means

Use a finite spherical planet with an addressable surface and streamed detail. Radius is chosen when creating a world. Changing it after exploration alters distances and saved positions, so treat that as a new world or a deliberate migration.

| Proposed radius | Diameter | Total surface, including oceans | Great-circle distance around planet | Circuit at a constant 60 km/h |
|---|---:|---:|---:|---:|
| 250 km | 500 km | 785,398 km² | 1,571 km | 26.2 hours |
| 1,000 km | 2,000 km | 12,566,371 km² | 6,283 km | 104.7 hours |

These are mathematical illustrations, calculated from area `4πr²`, circumference `2πr`, and time `distance / speed`. They are not benchmark results. The flight example is a proposed in-game speed, includes no stops, and does not imply a particular bird's biological cruising speed.

Start the architecture proof at 250 km radius and run a 1,000 km stress case before committing to the release size. Use the same planet architecture at both sizes. A larger radius should not trigger a change to a separate ground-world implementation.

Curvature is an art and gameplay consideration. On an unobstructed ideal sphere, the geometric horizon at 1.5 m eye height is approximately 0.87 km away at 250 km radius and 1.73 km away at 1,000 km radius. Elevated terrain changes the view. Evaluate whether that curvature supports the desired ground-level atmosphere before choosing a default.

Bookmarks, destination selection, and accelerated God travel are core features. Natural movement gives local places meaning; planetary travel lets the player reach those places without spending every session crossing open water.

## 6. Recommended technology

### Native Unreal Engine project

Use Unreal Engine 5 as the recommended PC foundation, with a version pinned after the first packaged-build test. Keep geographic data, generation, streaming, edits, and saves in C++. Use Blueprints and UMG for interaction orchestration, tuning, menus, and presentation.

Epic documents large-world support through double-precision core types, with precision audits needed when systems cast back to float. Its Sky Atmosphere supports ground-to-space views and configurable planetary curvature. These capabilities fit the requested camera range. [S1, S2]

The spherical terrain, radial movement, edits, and persistence remain custom systems. World Partition provides grid-based streaming; PCG supports hierarchical and runtime generation near sources. Evaluate these as supporting tools where their data and scheduling fit. Keep the canonical planet independent of their transient generated objects. [S3, S4]

The first technical spike should test runtime terrain mesh updates, collision replacement, vegetation instancing, camera-relative materials, and a packaged executable. Select or refine the terrain rendering component from those measurements. An editor-only demo is insufficient evidence for the native game.

Godot remains a credible alternative for a smaller stylized production. Its documentation describes precision issues in huge worlds, origin shifting, and the custom editor/export builds needed for double precision. A team can evaluate it if Unreal iteration cost becomes a demonstrated obstacle. Do not build parallel engines by default. [S7]

### Suggested module boundaries

| Module | Owns |
|---|---|
| `PlanetCore` | World definitions, coordinate conversions, stable cell IDs, authoritative sampling |
| `PlanetGeneration` | Continental detail, climate, biome rules, versioned random functions |
| `PlanetTerrain` | Terrain patches, level of detail, edge stitching, normals, materials |
| `PlanetStreaming` | Work queues, cache budgets, load/unload priorities, cancellation |
| `PlanetEditing` | Brushes, authored layers, transactions, undo, invalidation |
| `PlanetVegetation` | Stable placement, region batches, distant canopy representations |
| `PlanetTraversal` | God, bird, and animal controllers, radial gravity, safe mode switches |
| `PlanetPersistence` | Save manifest, compressed edits, object exceptions, recovery, export |
| `PlanetUI` | Creator tools, world library, settings, bookmarks, save status |
| `PlanetDiagnostics` | Performance captures, seam overlays, coordinate probes, determinism checks |

Simulation and save state must remain independent of render objects. One mesh, actor, or instanced batch can be discarded without deleting the world information it represented.

## 7. One authoritative planet

The world definition combines the seed, generator version, planet radius, sea level, macro geographic fields, authored edits, persistent object changes, and relevant simulation state.

Expose a canonical sampler that returns elevation, normal or slope, water status, biome, vegetation rules, and revision at a planet location. Terrain rendering, ground collision, map coloring, avatar grounding, and object placement derive from that shared definition or validated authoritative cached tiles.

Do not allow a shader-only displacement function and an unrelated CPU collision function to drift apart. Share height samples where practical; otherwise establish an explicit numerical tolerance and validate it.

### Surface addressing and terrain detail

Use a cube mapped onto a sphere, with a quadtree on each of its six faces. Patches split into smaller patches as screen-space detail requires. The planetmap project documents this approach to streamed planetary heightfields, including numerical stability and crack handling. Treat it as an engineering reference rather than an assumed production dependency. [S5]

Separate persistent world cells from render patches. A tree, bookmark, terrain edit, or save record must retain its identity when a render patch splits or merges.

Keep major geography in stable low-frequency fields. Finer levels add bounded detail around the same ridges, valleys, and shorelines. Preserve shoreline constraints so detail does not move the apparent coast by large distances during descent.

Implement cross-face neighbor mapping, shared edge samples, compatible refinement levels, and watertight stitching. Blend between resolutions to control popping. Visual skirts alone cannot establish safe ground collision. The established terrain-LOD principle is a bounded working set of detailed terrain around the viewer with smooth transitions; NVIDIA's geometry-clipmap chapter describes these principles in a different terrain organization. [S6]

### Coordinates and gravity

Store canonical world measurements in meters and global positions in high precision. Make conversion to Unreal's centimeter convention explicit at the integration boundary. Use region-relative or camera-relative values for rendering and relevant local calculations.

At any surface position, outward radial direction defines up and gravity points toward the center. Ground movement follows a local tangent frame. Carry orientation continuously across that frame as the animal moves. Do not make navigation depend on an unstable longitude direction at a pole.

Unreal's rendering documentation recommends translated/camera-relative space for precision and performance. Apply that principle to custom terrain and material calculations, then test shadows, foliage, water, and effects far from the original spawn. [S8]

### Streaming

Maintain explicit memory and work budgets. Keep coarse parent terrain visible until replacement detail is ready. Prioritize near terrain, the travel direction, visible error, and imminent landing locations. Cancel obsolete jobs when the player changes direction or teleports. Return jobs with world and region revision IDs and discard stale results.

Collision readiness is separate from visual readiness. Prefetch and validate a landing area before transferring the animal into it. A brief Preparing destination transition is acceptable for long jumps in the first version. Continuous descent without a visible pause is a measured polish goal.

Use different working sets for orbit, high flight, low flight, and walking. Large authored changes rebuild affected data asynchronously. A whole-planet edit may invalidate coarse summaries globally, even when detailed reconstruction remains demand-driven.

## 8. Procedural geography, biomes, and forests

### Generation layers

1. **Authored continental structure:** land, ocean basins, shelf transitions, protected coastlines.
2. **Regional landforms:** ridge paths, foothills, valleys, plateaus, basins.
3. **Climate fields:** latitude, elevation, moisture, ocean proximity, and a coarse wind/rain-shadow influence.
4. **Biome assignment:** climate-derived defaults plus explicit player overrides.
5. **Ecological detail:** stable vegetation, rocks, clearings, ground materials, and ambient audio regions.
6. **Local visual detail:** grass, surface roughness, leaf movement, and other bounded presentation detail.

These climate rules are deliberate approximations for believable environments. A full atmospheric or geological simulator is a separate project scope.

For Milestone 2, use grassland, temperate forest, desert, and alpine/snow, with ocean and coastal transitions. Milestone 1 needs only grass, one forest family, rock, and ocean. Add rainforest, boreal forest, wetlands, and tundra once blending, generation quality, and streaming are reliable.

### The forest identity contract

| Viewing scale | Representation |
|---|---|
| Distant orbit | Forest coverage, biome color, terrain and canopy shading |
| Regional flight | Canopy masses and simplified forest clusters |
| Low flight | Individual trees using simpler models or impostors |
| Ground | Nearby detailed trees, rocks, grass, and relevant colliders |

Use a game-owned deterministic hash or random generator keyed by world seed, persistent cell address, object category, and candidate index. Placement must be independent of visit order, render LOD, thread completion order, and unrelated random events.

Batch vegetation by region, species, and detail level. Instantiate collision only where needed. Save persistent exceptions such as a removed tree, planted object, or cleared patch. A changed tree should not reshuffle its neighbors.

### Water and rivers

Begin with a spherical ocean surface and bathymetry derived from the same terrain. Update wet/dry state, vegetation eligibility, and shoreline appearance when sea level changes.

Rivers and lakes require drainage context beyond one local tile. Add a coarse drainage/basin graph before detailed channels. Regional edits may invalidate downstream areas outside the brush footprint. Until that system exists, do not imply that arbitrary sculpting produces physically correct, instantly recomputed rivers.

A heightfield supports one surface elevation per radial direction. Extensive caves, tunnels, and overhangs require additional geometry or volumetric data. A later hybrid can use localized cave volumes while retaining a heightfield for the global surface.

### A living-world expansion

If ecological experimentation becomes a priority, add local animal behavior and region-level vegetation or weather state after the exploration foundation. Nearby regions can run detailed behavior; distant regions use saved summaries and bounded catch-up rules. Persistent geography does not require every animal and tree to update every frame.

## 9. Saving and protecting the world

The player-facing system includes named world slots, thumbnails, manual Save, autosave, previous snapshots, Duplicate World, and portable Import/Export. Save position, heading, selected form, bookmarks, world time, and relevant settings.

### Required save contents

| Category | Persisted data |
|---|---|
| Identity and compatibility | World ID, name, save-format version, generator version, content mapping versions |
| World definition | Seed, radius, units, sea level, generation and climate parameters |
| Authored geography | Continental fields, height edits, biome overrides, vegetation paint, locked regions |
| Persistent changes | Stable object IDs and exceptions, placed landmarks, saved simulation state |
| Player state | Geographic position, orientation, mode, bookmarks, time |
| Integrity | Revision identifiers, checksums or equivalent validation, last complete save information |

A seed is one input to reconstruction. Preserve the generator contract and authored data as well. Pin supported generator versions or provide a deliberate, tested migration. Older worlds must not silently turn into different planets when noise functions, asset ordering, or biome rules change.

Use compressed region records plus a manifest and consolidated edit checkpoints. Generated render meshes and other reproducible caches remain disposable. Save-size growth depends on authored area, edit resolution, and persistent simulation changes; avoid promising universally tiny files.

Write to a new temporary save, validate it, then commit with an appropriate atomic replacement strategy. Retain the previous complete save. Show Saved only after success. On failure, keep the in-memory world and offer retry or export. Snapshot global changes before applying them.

Undo and durable saving are distinct. Define an undo-history limit and compact old operations into snapshots so history does not grow without bound. Export a portable world package containing the necessary definition and changes, with a clear compatibility version.

## 10. Build sequence and acceptance gates

### Milestone 0 — Prove the planet foundation

Build a packaged Windows executable with a spherical terrain test world, a God camera, runtime patch refinement, stable coordinates, shared collision sampling, one editable patch, and a minimal save/reload path. Include a seeded vegetation sample early enough to expose unstable object identity.

**Gate:** Traverse polar regions, cube-face boundaries, mixed-detail edges, and the opposite side of the planet without geography changing or collision becoming unsafe. Run the same harness at both proposed radii. Record target hardware, resolution, settings, frame times, memory, and generation queue behavior.

### Milestone 1 — Prove the complete creative journey

Implement this exact sequence:

> Paint an island → raise a ridge → add a forest → mark a peak from orbit → fly there → land as an animal → change a small area → save → close the game → reload → revisit the same changed place.

Include ocean, grass, one forest family, exposed rock, one bird, one quadruped, undo, a bookmark, and a basic world slot. The entire surface remains navigable using the coarse-to-fine planet system, even while art variety is deliberately small.

**Gate:** The experience works in a packaged build and survives leaving/reloading regions. A new player can complete it with the game's own hints.

### Milestone 2 — Deliver the first substantial sandbox

Add the full initial brush set, four land biomes, blended coasts, better tree variation, improved flight and walking, daylight, sea-level tools, world library, autosave recovery, import/export, remappable controls, and quality presets.

**Gate:** Multi-biome travel remains interesting and stable; edits propagate to orbit, local geometry, vegetation, collision, and saves. Long exploration sessions stay within established memory and frame-time budgets.

### Milestone 3 — Expand environmental richness

Add drainage-based rivers and lakes, additional biomes, selected-region naturalization, weather presentation, better sound, richer landform families, photography tools, and optional local fauna. Evaluate 1,000 km as a shipping setting using the same reliability suite.

**Gate:** Regional features remain coherent across tile boundaries and edits. New effects fit the measured performance budget and do not weaken saving or navigation.

### Milestone 4 — Add experimental god powers

Choose from fire and regrowth, meteor impacts, volcanism, local erosion, caves, underwater exploration, more species, or ecological experiments. Each introduces its own persistent state and validation needs. Keep multiplayer, detailed civilization simulation, and whole-planet real-time ecosystems outside the initial roadmap.

Schedules and production estimates should follow Milestone 0 measurements and the actual team/hardware constraints. The terrain system is substantial custom engineering; a decorative globe alone does not retire that risk.

## 11. Verification that matters

| Test | Evidence required |
|---|---|
| Landmark continuity | A marked mountain and coastline remain at the same geographic coordinates from orbit to ground and back |
| Forest continuity | Stable tree IDs, species, and positions remain consistent after unloading, reverse travel, and reload |
| Generator determinism | Different cell generation orders produce the same canonical outputs within declared tolerances |
| Surface seams | Walking and flying across face boundaries, poles, and differing detail levels produces continuous terrain and safe collision |
| Edit propagation | A brush changes the appropriate ground, distant summaries, materials, vegetation, and collider revisions |
| Stale-job safety | An older background result cannot overwrite a newer player edit |
| Safe form switching | No burial, unsupported fall, or unexplained distant relocation at cliffs, canopies, and shorelines |
| High-speed travel | Detail queues remain bounded; unavailable close collision cannot be entered unsafely |
| Save reliability | Interrupted writes preserve a previous complete save or a validated new one |
| Compatibility | Older supported saves load faithfully or follow an explicit tested migration |
| Long-session performance | Repeated traversal and edits do not cause unbounded RAM, VRAM, object, or cache growth |
| New-player clarity | A player can create land, fly, walk, bookmark, and save without developer instructions |

Treat 60 fps at a selected desktop resolution/quality as a possible performance objective, not a current result. Before announcing specifications, identify the actual test CPU, GPU, RAM, and storage. Capture high-percentile frame time and traversal/editing spikes as well as average fps. A stable stationary scene is insufficient.

## 12. Ready-to-use implementation brief

Create a single-player native PC world-creation and exploration game in Unreal Engine 5. Use the supplied planet image as the visual mood. Build a custom persistent spherical planet core in C++, with God, Bird, and Animal modes querying one authoritative world. Begin with a 250 km radius test world and validate the same architecture at 1,000 km. Store geographic data in meters with high-precision global addressing and explicit engine-unit conversion.

Implement cube-sphere terrain patches, view-dependent refinement, continuous edges, regional streaming, canonical height/collision sampling, stable vegetation cells, revisioned edit transactions, and versioned saves. Retain authored coastlines and edits during procedural refinement. Use native UI and minimal exploration HUD. Start with one bird, one quadruped, one forest type, grass, rock, and ocean.

The first deliverable must prove the full paint → descend → fly → walk → edit → save → reload journey. Report the packaged build, controls, measured hardware/performance, acceptance-test evidence, and remaining limitations. Expand art and god powers only after this loop is reliable.

## Sources and evidence

These sources support specific engine capabilities and terrain principles. The proposed gameplay, scale targets, module design, scope, and milestones are recommendations synthesized for this project. Documentation was checked on December 5, 2026; pin and recheck the exact engine version at implementation.

- **[S1] Epic Games — Large World Coordinates.** Double-precision core types and precision considerations. [Official documentation](https://dev.epicgames.com/documentation/en-us/unreal-engine/large-world-coordinates-in-unreal-engine-5)
- **[S2] Epic Games — Sky Atmosphere.** Ground-to-space rendering, atmospheric perspective, and configurable planetary radius. [Official documentation](https://dev.epicgames.com/documentation/en-us/unreal-engine/sky-atmosphere-component-in-unreal-engine)
- **[S3] Epic Games — World Partition.** Grid-based, distance-driven world streaming and streaming sources. [Official documentation](https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-in-unreal-engine)
- **[S4] Epic Games — PCG Generation Modes.** Hierarchical and runtime generation around sources. [Official documentation](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-pcg-generation-modes-in-unreal-engine)
- **[S5] Ralith — Planetmap.** Author-maintained explanation of six cubemap quadtrees for streamed planetary heightfields. [Project source and README](https://github.com/Ralith/planetmap)
- **[S6] Arul Asirvatham and Hugues Hoppe — Terrain Rendering Using GPU-Based Geometry Clipmaps, GPU Gems 2.** Bounded detail, incremental terrain updates, and smooth transitions; historical algorithm reference, not a modern performance forecast. [NVIDIA chapter](https://developer.nvidia.com/gpugems/gpugems2/part-i-geometric-complexity/chapter-2-terrain-rendering-using-gpu-based-geometry)
- **[S7] Godot Engine — Large World Coordinates.** Floating-point precision, origin shifting, and double-precision build considerations. [Official documentation](https://docs.godotengine.org/en/stable/tutorials/physics/large_world_coordinates.html)
- **[S8] Epic Games — Large World Coordinates Rendering.** Camera-relative/translated coordinates and precision/performance tradeoffs. [Official documentation](https://dev.epicgames.com/documentation/en-us/unreal-engine/large-world-coordinates-rendering-in-unreal-engine-5)
