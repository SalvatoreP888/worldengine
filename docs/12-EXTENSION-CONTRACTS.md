# 12 — Engineering contracts for future extensions

These are proposed constraints for continuation, derived from the user's requirements and the current architecture. They are not claims that the baseline already implements every mechanism.

## 1. Canonical geography

Keep planet coordinates and the world definition independent of rendering. Every camera mode, terrain mesh, collider, distant map, and vegetation system should refer to the same geographic location. The current `field(world, direction)` is the seam around which to organize this work.

Use meters for canonical data. Document any rendering or physics conversion at one boundary. Keep the fixed 100000 m base radius unless the user changes that choice. Distinguish base radius, terrain elevation, water surface, and clearance above the local surface.

A pure heightfield gives one surface height for each outward direction. Caves and overhangs need separate data or a hybrid representation; a denser global heightfield does not add that topology.

## 2. Deterministic generation and compatibility

Tree and terrain identities must not depend on visit order, render patch splitting, worker completion order, or an unrelated random draw. The current stable tree key and seeded field provide useful invariants to retain.

Changes to noise, frequency bands, brush interpretation, biome thresholds, cell density, or asset ordering can alter a saved planet even if its JSON shape stays valid. Separate generator compatibility from save-container syntax. Keep the old generator available, explicitly migrate, or bake required authoritative fields; do not silently reinterpret all v1 worlds.

Store normalized directional data under a chosen future contract. The existing importer accepts near-unit vectors without normalizing them, so normalizing old input is a behavior change that needs a compatibility decision.

## 3. Rendering and LOD

Keep persistent cells separate from view-dependent meshes. A render patch may split or disappear without losing world edits or tree identity. Coarse parents should remain valid until child replacements are ready. Stitching, normals, surface shading, and collider agreement each need their own validation; a skirt only hides some visual gaps.

Use measured screen error and bounded resource queues when refining. The current constants are soft heuristics. Future quality presets should control meaningful working sets and budgets rather than changing the seed or fundamental geography.

## 4. Worker jobs

Worker messages should carry a world identity, world/generator revision, region address, requested detail level, and operation ID. Outputs must identify the input revision. A job that finished after a newer edit must be discarded or recomputed rather than applied over the player's changes.

Keep worker payloads serializable and transfer buffers deliberately. Bound in-flight jobs and memory. Prefer useful coarse detail and cancel work behind a rapid camera move. Main-thread integration still costs time; measure upload/mesh creation as well as sampling.

## 5. Editing transactions

Maintain user gestures as transactions. A drag may contain many dabs, but Undo should reverse the intended action. Preview state should not become durable data until committed. Regeneration should respect authored layers and invalidate affected derived data in a controlled order.

If an edit changes sea level or drainage, the impact may exceed the brush's local patch. Track broader summaries and region dependencies explicitly. Do not discard a user's manual exception merely because a new tree patch was generated.

## 6. Traversal and physics

Define radial up/gravity and tangent frames explicitly. Carry orientation smoothly across the sphere and test both poles. A body above a mathematical height sample is not automatically above a coarse visible triangle or obstacle.

Separate simulation time from rendering time and performance measurement. If using fixed-step physics, cap catch-up work and interpolate presentation. Document how local origins affect bodies, velocities, ray queries, colliders, particles, and camera tracking.

At transitions, define a valid arrival point and require the necessary terrain/collision to be ready. A short preparation transition is preferable to an unsupported landing. Preserve location and heading in a way the player can understand.

## 7. Save transactions

Save serializable authoritative state, not Three.js objects. Treat generated meshes and reproducible caches as disposable. Persist edits, object exceptions, and any simulation outcomes that cannot be reconstructed.

A save operation must have a clear success/failure boundary. Keep a previous complete copy and avoid overwriting unreadable data during a silent fallback. For multiple slots/tabs or desktop updates, define conflict and migration behavior. Keep export/import portable and validate at the boundary.

Player position, mode, bookmarks, sun/time, and undo history require deliberate decisions; they are not currently persisted by v1. Document which are durable, which are session preferences, and which are disposable.

## 8. Simulation scope

The user's request establishes an explorable persistent world, not continuous full-fidelity simulation of every tree and creature. If ecology is added, active nearby behavior and coarse distant region state need explicit synchronization and saved timestamps. Time acceleration magnifies those consistency requirements.

## 9. UI and input ownership

Keep creator tools accessible in God view and exploration unobstructed. Menus, text fields, pointer capture, camera dragging, and character movement must have clear ownership. Remapping controls, reduced-motion options, and touch support should not create accidental paint or stuck movement.

The renderer is not the owner of game rules. Avoid coupling scene disposal to deleting saveable entities. Keep diagnostics available without making implementation details part of normal player UI.

## 10. Evidence before release claims

CPU tests establish mathematical and serialization invariants. Browser tests establish module loading, graphics behavior, DOM input, file operations, and visible gameplay. Benchmarks establish performance only for recorded hardware/settings/scenarios. Desktop package tests establish installation and platform behavior. Keep those evidence categories separate in every release report.
