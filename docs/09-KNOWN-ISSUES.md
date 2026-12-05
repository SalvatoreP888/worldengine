# Known issues, limitations, and review priorities

## Read this before changing the prototype

This handoff preserves the approved v0.1 implementation. The user called it a solid prototype and requested documentation for a new agent. That is useful product feedback; it is not a recorded browser, hardware, performance, or release-certification test.

The findings below come from static inspection of the bundled source. They distinguish behavior that follows directly from the code from visual outcomes that still need a browser reproduction. No gameplay code was changed during this review.

The earlier authoring environment could not download Three.js. During handoff preparation, the parent agent recovered the official pinned `three@0.160.1` package. Dependency recovery removes that particular blocker; it does not by itself prove that the renderer or every interaction has been tested. Refer to the bundle's verification records for any subsequently executed checks.

### Evidence and priority labels

| Label | Meaning |
|---|---|
| **Confirmed code behavior** | Directly established by the current source; a particular visible symptom may still need a browser recording. |
| **Static risk / reproduce** | A credible failure path identified by inspection, without an executed end-to-end reproduction in this review. |
| **Scope limit** | Intentionally absent or incomplete functionality, rather than a regression. |
| **P1** | Resolve or explicitly bound before the next dependable playable milestone. This does not mean every item is a currently observed crash. |
| **P2** | Important correction or refinement after the baseline can be reproduced. |
| **P3** | Follow-on polish or scope expansion. |

## Priority overview

| ID | Priority | Finding | Evidence |
|---|---|---|---|
| LP-01 | P1 | End-to-end WebGL quality and performance need a recorded baseline | Verification gap |
| LP-02 | P1 | Editing replaces the entire terrain cache, with a possible empty-terrain interval | Confirmed code behavior |
| LP-03 | P1 | Sampling the continuous height field does not establish collision with visible triangles | Static risk / scope limit |
| LP-04 | P1 | Generation work can block the main thread; nominal budgets are soft | Confirmed code behavior |
| LP-05 | P1 | One manual save slot, silent restore failure, and no recovery copy | Confirmed code behavior |
| LP-06 | P2 | Mountain silhouettes outside the base sphere cannot be picked | Confirmed code behavior |
| LP-07 | P2 | FPS display cannot reveal the full size of long frame stalls | Confirmed code behavior |
| LP-08 | P2 | Weak biome paint can do nothing or mask a prior override | Confirmed code behavior |
| LP-09 | P2 | Imported near-unit brush directions are accepted without normalization | Confirmed code behavior |
| LP-10 | P2 | Camera heading near poles needs validation | Static risk / reproduce |
| LP-11 | P2 | LOD and vegetation changes are abrupt; topology and smooth transitions are unfinished | Confirmed code behavior; visual severity unmeasured |
| LP-12 | P2 | Atmospheric appearance changes abruptly with camera mode/altitude | Confirmed code behavior; art judgment pending |
| LP-13 | P2 | Input, responsive layout, and context loss need targeted checks | Verification gap and scope limits |
| LP-14 | P2 | Source and standalone HTML can diverge during future development | Maintenance risk |

## LP-01 — Establish a reproducible visual baseline

**Why it matters:** The nine existing tests import `world.mjs`; they do not initialize Three.js, load assets, construct GPU buffers, exercise DOM events, or display a frame. A green unit-test run therefore cannot establish that the complete game starts or looks correct.

**Required evidence:** Run the source project with the pinned dependency, capture the blank globe, a seeded globe, an edited globe, and near-ground forest. Exercise the full paint → explore → export → restart → import journey. Record browser version, OS, CPU, GPU, resolution, device-pixel ratio, console errors, and actual frame timings.

**Source:** [world tests](../project/tests/world.test.mjs); [entry point](../project/index.html); [renderer](../project/src/game.mjs).

## LP-02 — Edits discard every terrain mesh

`replaceWorld()` calls `resetTiles()`. The reset disposes all cached terrain geometry, empties `visible`, creates six root meshes with `visible = false`, and sets `dirty`. The frame loop does not call `selectTiles()` until its `now - lastSelect > 180` condition is satisfied.

Consequently, an edit can leave no visible terrain until the next selection pass—up to roughly that scheduling interval, in addition to generation work. The same path applies to painting, undo/redo, sea-level changes, Generate, Blank ocean, and Import. The reset also discards every tree patch.

**Reproduction:** Capture a frame-by-frame recording while painting short strokes on a generated planet, then repeatedly undo and redo. Look for the surface or forest disappearing and returning. Repeat with many saved strokes, where regeneration is more expensive.

**Repair direction:** Keep a valid coarse parent representation visible while replacement meshes are prepared. Start with a coherent immediate root fallback; then invalidate only affected regions and ancestor summaries. Preserve operation ordering and undo behavior.

**Acceptance:** There is never a frame with the whole terrain absent because an edit was committed. New geometry and its derived vegetation refer to a coherent world revision.

**Source:** `replaceWorld`, `resetTiles`, `meshFor`, `tick` in [game.mjs](../project/src/game.mjs).

## LP-03 — Ground clearance is sampled, not physically resolved

The survey camera is placed at `RADIUS + field(...).surface + surveyHeight`, with a minimum `surveyHeight` of 3 m. That is continuous radial field sampling. The rendered surface consists of finite triangles at the currently available LOD. No physics engine, triangle collision, swept movement, tree collision, or landing-readiness system exists.

At a local valley or rough feature, a coarse triangle can lie above the sampled height; elsewhere it can lie below it. A camera that is mathematically above the field can therefore still intersect or float relative to the visible surface. Terrain edits and regenerated LODs can also produce abrupt changes in camera height. These outcomes need visual reproduction; the absence of physical collision is confirmed.

**Reproduction:** Descend to 3–10 m over rugged edited terrain. Move across detail boundaries, slopes, shorelines, and a cube-face edge. Compare the reported altitude with the visible surface. Raise or lower terrain near the previous survey location and return.

**Repair direction:** Define the supported surface-clearance contract and share terrain samples between rendered geometry and local collision. Require destination readiness before landing. Add a walking animal only after grounding and traversal have a deliberate collision solution.

**Source:** `updateCamera`, `meshFor`, `selectTiles` in [game.mjs](../project/src/game.mjs); `field` in [world.mjs](../project/src/world.mjs).

## LP-04 — Streaming budgets do not bound every expensive operation

`processTiles()` builds at most four queued tiles per invocation and checks elapsed time against 10 ms **after** each tile. One tile can itself exceed that allowance. `resetTiles()` builds all six roots synchronously. `selectTiles()` may create missing ancestor meshes synchronously through `ensure(t, true)`.

Every terrain sample scans all saved strokes. Each brush cursor rebuild samples 96 points, allocates new geometry, and runs again every third frame while active. Tree-patch construction is also synchronous. These costs increase with stroke count and nearby detail.

The `MAX_VISIBLE = 300` condition governs whether a node splits; it is not an exact final-leaf cap because recursion can still emit pending sibling nodes. `MAX_CACHE = 420` is a pruning target, not a hard allocation boundary: roots, visible items, and queued items are protected, and queue processing occurs after selection. Do not advertise either constant as a proven maximum memory budget.

**Reproduction:** Profile a clean seed, then 100, 500, and near-limit edit dabs; measure paint commit, undo, low flight, and tree entry. Capture frame-time percentiles and individual stalls rather than only the HUD number.

**Repair direction:** Add real timing counters; preserve coarse geometry; spatially index edits; budget and cancel generation work; then move appropriate pure generation into workers with world-revision checks. Avoid changing noise or placement identity merely to make a benchmark faster.

**Source:** `field` in [world.mjs](../project/src/world.mjs); `processTiles`, `ensure`, `selectTiles`, `resetTiles`, `drawCursor`, `treePatch` in [game.mjs](../project/src/game.mjs).

## LP-05 — Persistence is a prototype single-slot system

The only local slot is `living-planet-world-v1`. Saving is manual. Startup parses and validates that value, but the catch block silently falls back to a blank world on failure. A later Save can overwrite the unreadable original. There is no automatic recovery copy, explicit corrupted-save dialog, autosave schedule, slot library, multi-tab conflict check, or before-unload reminder.

Saved state covers the world definition, not camera position, sun angle, undo history, bookmarks, characters, or time. `VERSION = 1` is the compatibility marker; the file has no independent generator-version field. Changes to generation algorithms therefore need a deliberate compatibility policy.

**Reproduction:** Save an edited world and restart. Separately, in a disposable browser profile, put invalid JSON in that slot and reload. Check that no stored production/user world is endangered during this test. Exercise a storage write failure and export as the fallback.

**Repair direction:** Keep portable exports working; add visible restore errors and an untouched recovery copy before overwriting failed data; introduce snapshots/slots and generator compatibility deliberately. Browser storage and downloads require separate verification. The export toast reflects an initiated download, not confirmation that the user has retained the file.

**Source:** startup storage load, `save`, `exportWorld`, import handler in [game.mjs](../project/src/game.mjs); `VERSION`, `validateWorld` in [world.mjs](../project/src/world.mjs).

## LP-06 — Terrain picking is gated by the base sphere

`getHit()` first intersects the ray with a sphere of radius exactly 100,000 m. If that ray misses, the function returns before checking visible terrain meshes. A ray can hit a mountain silhouette, or an elevated sea surface near the limb, while missing that smaller sphere.

**Reproduction:** Raise a peak near the visible planet edge and try to paint the part extending beyond the base-sphere silhouette. Repeat after increasing sea level. Compare a visible mesh ray hit with the tool's actual response.

**Repair direction:** Query eligible visible terrain first or use a conservative bounding sphere for broad-phase picking. Keep a carefully defined fallback for unavailable close geometry. Avoid allowing hidden terrain skirts to become the authoritative surface hit.

**Source:** `getHit` in [game.mjs](../project/src/game.mjs).

## LP-07 — The HUD hides very slow frames

`tick()` clamps `dt` to at most 0.05 seconds for movement, then derives the FPS sample from `1 / dt`. Any longer frame therefore contributes a sample of 20 fps rather than its actual frame rate. The displayed value is additionally smoothed. This is a confirmed metric limitation, not evidence that the game reaches 20 fps on a particular machine.

**Repair direction:** Keep a bounded simulation step if desired, but measure frame timing from a separate unclamped interval. Track percentiles, long tasks, tile-build duration, and queue size. Label the existing number as a rough indicator until corrected.

**Source:** `tick` in [game.mjs](../project/src/game.mjs).

## LP-08 — Weak biome paint has unexpected threshold behavior

In `field()`, a biome dab becomes the candidate override when its influence `a > 0.2`. The final override is applied only if the candidate weight `> 0.22`. As a result, biome brush strengths at or below 22% have no visible biome effect at their center. A later dab whose local influence is between 0.2 and 0.22 can replace an earlier strong candidate, after which the final check applies neither candidate and falls back to the automatic biome.

**Reproduction:** Paint a strong forest override on dry land, then overlap it with a 21% biome stroke. Inspect points in the overlap and transition ring. Compare with the automatic biome at those positions.

**Repair direction:** Decide whether biome tools are categorical overrides or weighted blends. Use one consistent threshold and preserve the previous valid override when a new weak contribution does not qualify. Keep the original v1 interpretation available when changing persisted-world semantics.

**Source:** biome branches and final override in `field` in [world.mjs](../project/src/world.mjs).

## LP-09 — Import accepts directions that the field assumes are unit length

`validateWorld()` permits a brush-direction norm from 0.9 through 1.1 and copies the vector unchanged. `makeStroke()` normalizes directions for UI-created strokes, but import does not. Dot-product brush tests assume unit directions. For example, an accepted imported direction `[0, 0, 0.95]` cannot reach the edge threshold of a sufficiently small brush, so that stroke may have no effect anywhere.

**Repair direction:** Normalize accepted near-unit directions during import, or require a much tighter declared unit-length tolerance. Define migration behavior rather than silently modifying old hand-authored files. Add a targeted validation/semantic test.

**Source:** `makeStroke`, `validateWorld`, `compileWorld`, `field` in [world.mjs](../project/src/world.mjs).

## LP-10 — Polar heading continuity is unproven

`basis()` derives east from world-Y crossed with the radial normal and substitutes a fixed axis very near a pole. Survey yaw is stored against that freshly computed basis. As a route passes a pole, the local compass frame can change abruptly. Orbit latitude is clamped away from the exact pole, but survey travel is not.

**Reproduction:** Travel toward and across each pole at low and high survey altitudes while recording the heading, camera roll, and movement direction. Test a path slightly offset from the pole too. A unit-length position vector alone is not proof of smooth orientation.

**Repair direction:** Preserve a transported tangent orientation, or explicitly define and test the desired compass behavior. Confirm that the fix does not change global world coordinates or tree identities.

**Source:** `basis`, `updateCamera`, `setMode` in [game.mjs](../project/src/game.mjs).

## LP-11 — LOD and forest presentation are still coarse

The terrain switches from a parent to its children when all children are cached. It has downward skirts, but no geomorph, hysteresis band, neighbor-level balancing, cross-patch normal sharing, or explicit collision stitching. Shared sample positions help consistency; they do not guarantee crack-free shading or smooth animation at unequal LODs.

The horizon expression gates refinement, not full planet-patch visibility. Back-facing regions retain coarse representatives. Trees disappear above a 1,300 m clearance threshold. Below it, up to four patches are built per vegetation update, and only the nearest 75 selected patches are kept; there is no canopy-proxy transition between orbit biome color and individual conifers.

**Checks:** Descend and ascend repeatedly over the same forest; move sideways across an LOD boundary; inspect cube-face corners and steep ridges. Confirm that coverage and geography stay consistent even where visual detail changes abruptly.

**Winding review:** The six `faceDirection()` mappings paired with top-surface indices `(a, b, c)` and `(b, e, c)` have outward orientation by inspection. This review found no basis for claiming that all terrain faces are inverted. Still verify all faces and skirts in wireframe and a normal-debug material before making global winding changes.

**Source:** `faceDirection` in [world.mjs](../project/src/world.mjs); `meshFor`, `selectTiles`, `updateTrees` in [game.mjs](../project/src/game.mjs).

## LP-12 — Atmosphere and sunlight are presentation controls

The atmosphere is an additive limb sphere. It is toggled according to absolute altitude above the base radius (`> 3,500 m`), while the survey background tint uses height above the local surface. Switching modes or crossing thresholds may create visible jumps. There is no depth fog, volumetric cloud system, physically simulated sky, shadow-map setup, or saved time-of-day state.

The directional sunlight direction stays fixed in the global coordinate frame as the camera-relative origin changes. An unshifted directional light and target are not, by themselves, proof of a floating-origin lighting bug: their difference vector remains constant. Test lighting visually rather than automatically adding origin translation to one of them.

**Acceptance:** Any replacement sky system must retain readable terrain and the approved color mood at orbit, mountain height, and forest-floor views. Save daylight separately only when that is an intentional format feature.

**Source:** atmosphere material, `setSun`, `updateCamera`, renderer setup in [game.mjs](../project/src/game.mjs).

## LP-13 — Input and browser lifecycle gaps

- Brush strokes append dabs from incoming pointer positions; there is no interpolation across a large gap between pointer events. Fast small-brush drags may leave gaps.
- There is one global `gesture`. Multi-pointer authoring and mixed touch/mouse behavior are not defined.
- Keyboard movement ignores new keydown events in inputs, but the animation loop is not a general pause/menu system.
- `blur` clears keys, which helps prevent stuck movement; it does not establish every pointer-capture/cancel case.
- Context loss shows a toast and asks the player to save and refresh. Automatic GPU restoration is not implemented.
- Responsive CSS and a touch movement pad exist, but keyboard-free import/export, tall/short layouts, and all touch gestures require a real-device or browser pass.

**Source:** pointer and keyboard handlers, `endGesture`, context-loss listener in [game.mjs](../project/src/game.mjs); [style.css](../project/src/style.css).

## LP-14 — Keep the two deliverable forms synchronized

The project imports separate modules; the standalone HTML embeds copies of world and game code and loads Three.js from a CDN. Editing one does not automatically edit the other. Treat `project/` as the development source, regenerate the standalone through a reproducible step, and compare behavior and declared versions before releasing either.

An exact library version is pinned in the original package manifest, but the original source has no lockfile or desktop installer. Any lockfile, vendor archive, generator, or packaging helper added during this handoff is supplemental tooling, not evidence that the untouched v0.1 was already built with it.

**Source:** [package.json](../project/package.json), [index.html](../project/index.html), [standalone prototype](../prototype/Living_Planet_v0.1.html).

## Explicit scope limits

The current camera is survey flight. It is not a bird avatar, a walking animal, or a physical flight model. Water is a sea-level surface with depth-based coloring. Terrain has one radial surface height. There are no caves, rivers, dynamic ecology, multiplayer, character animation, bookmark system, cloud saves, or Electron build in the baseline runtime. These should remain clearly described as future work until implemented and verified.

## The next agent's first three tasks

1. **Reproduce and preserve the current experience.** Install the pinned dependency, record a browser baseline, run the existing tests, and retain an exported painted world. Fix startup/runtime blockers if observed without redesigning the approved UI.
2. **Make terrain travel and edits dependable.** Measure real frame timing; repair full-reset visibility, picking, and any demonstrated LOD/ground-clearance issue. Keep the 100 km radius and deterministic world contract. Add workers and regional invalidation only against measured costs.
3. **Protect saved work before enlarging the feature set.** Add explicit corrupted-save handling and recoverable snapshots, tighten import semantics, and establish generator compatibility. Then introduce the bird/animal journey on that stable foundation.

Use the test gates in [10-TESTING-AND-ACCEPTANCE.md](10-TESTING-AND-ACCEPTANCE.md) to close findings. Do not turn this audit into a wholesale rewrite or claim every possible symptom has already been observed.
