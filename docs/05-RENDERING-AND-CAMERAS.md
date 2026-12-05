# Rendering, terrain detail, cameras, and input — v0.1

This document maps the actual behavior of [project/src/game.mjs](../project/src/game.mjs). It is a continuation guide, not a claim that the prototype has completed visual, collision, or performance verification. The pure terrain function is documented separately in [World generation](04-WORLD-GENERATION.md).

## 1. Renderer and scene composition

| Component | Current configuration |
|---|---|
| Renderer | `THREE.WebGLRenderer`, antialiasing requested, high-performance power preference |
| Pixel ratio | `min(devicePixelRatio or 1, 1.6)` |
| Output | sRGB output, ACES filmic tone mapping, exposure 1.2 |
| Camera | Perspective, 49° vertical FOV, far plane 3,500,000 m |
| Ground material | Vertex-colored `MeshStandardMaterial`, roughness 0.96, metalness 0 |
| Ambient light | Hemisphere light, sky `0xbad6f5`, ground `0x354f46`, intensity 1.4 |
| Sun | Directional light `0xffeac3`, intensity 2.6 |
| Atmosphere | Additive transparent sphere with a view-angle limb shader |
| Stars | 2,300 seeded points on a distant sphere, 1.3-pixel point size |
| Brush ring | 96-segment line loop, transparent, depth test disabled |

There is no WebGPU renderer, post-processing chain, cloud system, texture atlas, shadow-map configuration, separate water material, or glTF asset pipeline in this version. Stylized trees use built-in geometries.

The sun slider places the directional light at `(sin(a)×10000, 6800, cos(a)×10000)` around the unchanged target. It rotates azimuth while retaining a fixed Y component. It does not store a planetary clock or simulate seasons.

**Source:** [game.mjs](../project/src/game.mjs), scene initialization, `setSun`.

## 2. Terrain tile representation

The six roots each represent one cube face. A tile descriptor contains:

```text
{ f, l, x, y, u, v, size, d, id, center, width }
```

- `f`: face index.
- `l`: refinement level.
- `x,y`: integer tile index at that level.
- `u,v,size`: cube-face footprint from `tileBounds()`.
- `d`: normalized direction through the tile center.
- `id`: `face/level/x/y` cache key.
- `center`: `d×RADIUS`, a reference point for local geometry.
- `width`: `size×RADIUS`, a nominal plane-space width used as an LOD heuristic.

The width is not an exact geodesic edge length. Refinement levels and tile identities are presentation choices; they are not the permanent tree-cell coordinates or saved paint records.

### Mesh construction

`N = 20` means 20×20 surface quads, using 21×21 = 441 height/color samples per tile. Each sample derives its direction from the tile's cube coordinates and queries the shared `field()`.

The vertex position is:

```text
direction×(RADIUS + sample.surface) − tile.center
```

There are 800 top-surface triangles. A perimeter of 80 vertices is duplicated downward to form skirts, adding 160 triangles and 80 vertices. A complete tile therefore has 521 vertices and 960 triangles before any renderer-side processing. The indexed geometry computes normals and a bounding sphere after construction.

Skirt depth is `clamp(tile.width×0.055, 1, 350)` meters. Their vertex colors are darkened to 80% of the associated top-edge color.

The skirts are a visual gap-covering measure. There is no cross-tile neighbor-level balancing, explicit crack-free stitching, geomorphing, synchronized edge normals, or physics collider generation. These remain important future validation and implementation work.

**Source:** [game.mjs](../project/src/game.mjs), `tileDesc`, `meshFor`.

## 3. Quadtree selection and cache

Current constants are:

| Constant | Value | Meaning |
|---|---:|---|
| `N` | 20 | Quads per tile edge |
| `MAX_LEVEL` | 15 | Maximum refinement depth |
| `MAX_CACHE` | 420 | Desired cached mesh count before pruning |
| `MAX_VISIBLE` | 300 | Refinement guard based on already selected leaves |
| Selection interval | 180 ms | Minimum interval between selection passes |
| Split threshold | 0.39 | Nominal tile width divided by adjusted camera distance |
| Generation count | 4 | Maximum queued tile builds attempted per frame |
| Generation elapsed check | 10 ms | Stop after a completed build if this threshold is exceeded |

At level 15, the nominal tile width is `200000/32768 ≈ 6.104 m`, giving nominal sample spacing of approximately 0.305 m. The actual selected detail depends on camera location, visibility heuristics, cache availability, and the refinement budget. This is a theoretical finest patch scale, not a promise of that detail over the whole sphere.

### Split decision

`selectTiles()` traverses roots in face order and children in Y-major, X-minor order. For each candidate:

1. Find its base-center distance to the camera.
2. Compute `front = dot(tileDirection, cameraDirection)`.
3. Compute a horizon heuristic `RADIUS / max(RADIUS+1, cameraRadius)` and angular allowance `tile.size×0.9`.
4. In survey mode and very close in angular direction (`front > 0.999`), also sample terrain height at the tile center to improve the distance estimate above mountains.
5. Use the smaller base-center or adjusted-center distance for the LOD score.
6. Split only when below max level, within the rough leaf budget, near the visible hemisphere, and score exceeds 0.39.

When a split is desired, all four children are requested. The parent remains visible until all four exist in the cache. When ready, traversal descends into those children.

The horizon test controls refinement; it does not remove every back-side coarse tile from the selected list. Three.js mesh culling and depth rendering still participate. Parent-to-children transition is a discrete replacement rather than a morph.

### Queue behavior

`ensure(tile, false)` places missing descriptors in `queued`. `ensure(tile, true)` builds immediately. `processTiles()` sorts queued candidates by distance to their base centers, builds at most four, and sets `dirty` so another selection can use the completed children.

The queue is cleared and rebuilt at each selection pass. This discards obsolete requests but is not asynchronous job cancellation: all mesh work occurs on the main thread. The elapsed-time check happens after each full tile, so a single expensive mesh may exceed the intended budget.

### Cache behavior

After selection, the code tries to prune cached nonvisible, nonroot, nonqueued tiles, oldest-use first. Cached parents can be reused when zooming away.

Treat both cache and visible counts as **soft limits**. Visible/queued/root meshes are exempt from eviction, so `MAX_CACHE` need not be a strict upper bound. The visible-count guard is checked during depth-first recursion and already queued siblings/roots can still be added, so `MAX_VISIBLE` is not a strict final leaf cap either.

An edit currently invokes `resetTiles()`, disposes all tile geometries, clears queues and tree groups, immediately reconstructs the six roots, and resumes refinement. No regional dirty map exists.

**Source:** [game.mjs](../project/src/game.mjs), `ensure`, `resetTiles`, `selectTiles`, `processTiles`.

## 4. Camera-relative rendering

`worldEye` stores the camera's canonical global meter position. Each frame, `origin` copies `worldEye` and the actual Three.js camera is placed at zero. The camera looks along the calculated forward direction with a radial/tangent-derived up vector.

Each visible terrain mesh moves to `tile.center - origin`. Its local vertex buffer remains unchanged. Tree patch groups use the same translation, and the atmosphere's center is moved to `-origin`.

This keeps local geometry relatively small while traversing a much larger world. It does not yet include a local physics frame, origin-shift event bus, or a complete audit of all future shaders and effects.

Stars remain centered in render space and do not follow `-origin`; they act as a distant sky background. The directional light and target also remain in the render scene, preserving their direction rather than representing a physical orbiting sun position.

The near plane becomes 0.12 m only when survey height is below 120 m; otherwise it is 0.7 m. The far plane remains 3,500,000 m. Precision and clipping need validation at every altitude.

**Source:** [game.mjs](../project/src/game.mjs), `updateCamera`, terrain/tree scene positioning.

## 5. Near-field vegetation renderer

Permanent tree placement is defined by `treeAt()` in `world.mjs`. Rendering groups that placement into level-10 cube-face patches:

- `TREE_LEVEL = 10`, so each face has 1,024×1,024 potential tree patches.
- Each patch evaluates `TREE_CELLS = 16` candidates per axis: 256 candidates.
- Thus the permanent per-face cell grid is `1024×16 = 16384`, matching `TREE_GRID`.

Each populated patch uses two `InstancedMesh` objects: one for trunks and one for crowns. Empty patches still have a group and count but no instanced geometry.

### Geometry and dimensions

The shared trunk is a five-sided unit-height cylinder with top radius 0.18 and bottom radius 0.28. The shared crown is a seven-sided unit-radius/unit-height cone. Instances align their local Y axis with the outward radial direction.

For scale parameter `s`:

| Part | Center above sampled terrain | Instance scale |
|---|---:|---|
| Trunk | `0.24s` | `(0.22s, 0.48s, 0.22s)` |
| Crown | `0.70s` | `(0.35s, 0.80s, 0.35s)` |

The crown top reaches approximately `1.10s`; the trunk bottom sits at the underlying field height. Crown color is a deterministic HSL variation from the saved world's seed and cell key.

There is no tree collider, animation, wind deformation, species selection, impostor system, or canopy-mesh LOD. Distant forests are simply the terrain's forest biome color.

### Selection and visibility

`updateTrees()` runs at most once per 160 ms. If the camera's height above the sampled surface exceeds 1,300 m, it hides the vegetation group and returns. Existing patches can remain cached while hidden.

Below that threshold, selection uses a nominal radius:

```text
limit = 850 + clamp(height, 0, 900) × 0.55
```

Potential nearby patches are collected on face projections within ±1.04 of the face bounds, accepted by center distance `< limit + 140`, sorted nearest-first, and truncated to 75 patches. At most four new tree patches are constructed per update. Patches no longer selected are removed.

This creates an abrupt altitude cutoff and a limited nearest-patch region. Cross-face continuity, appearance/disappearance, and total instance cost need visual testing. The 75-patch maximum corresponds to at most 19,200 candidate cells before biome/occupancy rejection, not a guaranteed visible tree count.

**Source:** [game.mjs](../project/src/game.mjs), `treePatch`, `clearTrees`, `updateTrees`; [world.mjs](../project/src/world.mjs), `treeAt`.

## 6. Atmosphere and background

The atmosphere is a sphere at radius 102,350 m. Its fragment opacity is proportional to `(1 − max(0, dot(normal, eyeDirection)))^3.4`, producing a view-angle rim. It is additive, transparent, front-sided, and does not write depth.

The sphere is visible only when altitude above the base radius exceeds `RADIUS×0.035 = 3500 m`. Close to the ground, a flat background-color interpolation provides the sky instead:

```text
sky = clamp(1 − surveyHeight/17000, 0, 1)
background = lerp(darkSpace, blueGraySky, sky×0.65)
starOpacity = 0.65×(1 − sky)
```

The close-range sky factor is applied only in survey mode. This is a stylized presentation approximation; it is not physically based atmospheric scattering, cloud occlusion, aerial perspective, or a seamless volumetric atmosphere model.

**Source:** [game.mjs](../project/src/game.mjs), atmosphere shaders and `updateCamera`.

## 7. God/orbit camera

Initial longitude is 0.47 radians, latitude 0.25 radians, and altitude 168,000 m above the base sphere. The direction is:

```text
(sin(longitude)×cos(latitude),
 sin(latitude),
 cos(longitude)×cos(latitude))
```

The camera position is that direction times `RADIUS + orbitAlt`, and it looks directly toward the planet center. Its tangent-up vector comes from `basis(direction)`.

Altitude is clamped to:

```text
minimum = max(110, sampledSurfaceHeight + 45)
maximum = 510000
```

This provides a sampled clearance, not a tested mesh/physics collision response. Orbit mode remains a center-looking view even close to the ground.

Right-, middle-, Shift-left-, or Rotate-tool dragging changes longitude by `−dx×0.005` and latitude by `+dy×0.005`. Latitude is limited just inside ±π/2. The Rotate / pan label does not mean an independent screen-space panning system exists.

## 8. Survey camera

Entering survey mode starts at 3,200 m above the sampled surface of the selected direction. Yaw resets to 0.25 radians and pitch to −0.24 radians. The creator panel hides and movement hints/crosshair appear.

The camera is **height-following free exploration**, not a ballistic flying creature. Every frame it evaluates terrain/water height under the current radial direction and positions itself at that surface plus `surveyHeight`.

Movement constructs local east/north tangent vectors from the radial normal. WASD/arrow input is combined, normalized to avoid faster diagonal movement, and advances the normal by:

```text
normal = normalize(normal + movementDirection × speed × dt / RADIUS)
speed  = (22 + 0.075×surveyHeight) × boost
boost  = 5 when Shift is held; otherwise 1
```

Speed is in approximately surface meters per second under this step approximation. It rises with altitude: at 3,200 m the nominal base speed is 262 m/s. The earlier illustrative 60 km/h bird speed is not the implemented survey speed.

Q/E change height by `max(12, 0.8×surveyHeight)×dt`. Height is clamped to 3–60,000 m. Looking changes yaw by `−dx×0.004`, pitch by `−dy×0.004`, with pitch constrained to −1.45 through +1.45 radians. Forward direction combines heading and radial normal using cosine/sine of pitch.

Changing pitch does not change WASD's tangent travel direction. The camera automatically rises/falls with sampled terrain to preserve requested clearance. It can pass through trees or other future obstacles because no collision system exists.

Returning to God view copies the current direction into orbit latitude/longitude, then uses an altitude of at least 8,000 m and otherwise current survey clearance plus sampled surface height plus 5,000 m. It is a direct mode change; there is no animated ground-to-orbit transition.

At the exact poles, `basis()` falls back to a fixed X direction when the cross product with global Y becomes nearly zero. This prevents a zero-length vector but does not guarantee smooth heading transport across poles. Validate polar travel before treating orientation as solved.

**Source:** [game.mjs](../project/src/game.mjs), `basis`, `orbitDirection`, `setMode`, `updateCamera`.

## 9. Picking and brush feedback

Pointer coordinates are mapped to normalized device coordinates and raycast through the camera. `getHit()` first intersects a mathematical sphere of radius `RADIUS`. If there is no positive front hit, it immediately returns `null`. Otherwise it raycasts visible terrain meshes and substitutes the nearest mesh hit when available.

This sphere-first gate has practical limits: elevated terrain projecting outside the base sphere's limb can be rejected before mesh raycasting, and water/terrain below the base radius is not represented by that analytic fallback. The mesh raycast also includes skirt geometry, because all selected tile triangles are eligible.

The cursor ring samples 96 directions at angular radius `brushRadius/RADIUS`, follows `field(...).surface`, and is lifted by `max(12, orbitAlt×0.0008)` meters. It disables depth testing and uses a high render order, so it can remain visible through intervening geometry. The ring rebuild allocates a fresh geometry and disposes the previous one.

An active paint gesture adds dabs and commits only on pointer release. Pointer cancellation discards uncommitted dabs. The code attempts pointer capture for consistent dragging; multi-touch gestures are not implemented.

**Source:** [game.mjs](../project/src/game.mjs), `getHit`, `drawCursor`, pointer handlers.

## 10. Input contract

| Input | Current effect |
|---|---|
| Left drag in God view | Paint with the selected tool, unless Shift/Rotate is active |
| Right/middle drag | Turn orbit camera; in survey mode, look |
| Shift-left drag | Turn orbit camera |
| Rotate / pan button | Toggle left-drag orbit rotation |
| Alt-left click in God view | Pick a location and immediately enter survey there |
| Explore button | Enter survey at the current orbit direction |
| God view button | Return from survey to orbit |
| Mouse wheel | Exponentially change orbit altitude or survey height |
| `+` / `−` UI buttons | Multiply altitude by 0.7 / 1.43 |
| WASD or arrow keys in survey | Tangent movement |
| Q/E in survey | Descend/ascend |
| Shift in survey | Five-times movement speed |
| Ctrl/Cmd+S | Save the world locally |
| Ctrl/Cmd+Z | Undo |
| Ctrl/Cmd+Shift+Z | Redo |
| On-screen directional pad | Adds/removes the corresponding movement keys on pointer events |

There is no implemented `1/2/3` mode switching, bracket brush resizing, Ctrl+Y redo, Esc pause, pointer lock, remapping interface, or controller support. Those appeared as proposals in planning, not as shipped controls.

Keyboard actions are ignored while an input/textarea/select is focused. Keyup clears active keys, and window blur clears the key set. Continuous movement is not globally paused simply because another interface control is being used.

Wheel deltas are clamped to ±220 and use factor `exp(delta×0.0015)`. World-camera near/far and input changes mark terrain selection dirty, but substantial terrain work still waits for the next selection/update.

**Source:** [game.mjs](../project/src/game.mjs), `zoom`, pointer handlers, key handlers; [index.html](../project/index.html), control elements.

## 11. Performance and correctness priorities for continuation

The following are future tasks, not verified fixes:

1. Establish an actual WebGL screenshot and interaction baseline on named hardware.
2. Use unmodified frame timestamps for metrics; keep simulation clamping separate from FPS reporting.
3. Measure sample, allocation, mesh-build, selection, and tree-build costs independently.
4. Add worker generation and spatial edit indexing only after the current field remains reproducible in tests.
5. Replace abrupt terrain and vegetation transitions with measured LOD strategies, including cross-face validation.
6. Resolve continuous field versus visible triangle height before adding a walking avatar or physical landing.
7. Introduce safe local collision and radial movement without assuming the height-following camera is a physical controller.
8. Define context restoration and render-resource disposal for future scene reloads.

Preserving the current prototype while documenting these limitations gives the next agent a concrete starting point and avoids treating architectural intentions as completed systems.
