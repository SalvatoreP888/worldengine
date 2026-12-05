# 11 — Continuation roadmap and definition of done

The next agent should preserve the approved prototype and work toward the complete creation/exploration journey. This roadmap specifies dependencies and evidence, not a delivery schedule. The intended result is a downloadable PC game built on Three.js with a 100 km-radius planet.

## Phase A — Establish and protect the baseline

**Work:** Install the bundled dependency, run the existing tests, launch the canonical project, export any user world, and capture the first complete manual baseline. Record hardware, browser, viewport, console output, real frame times, and representative views. Verify the original and offline combined HTML separately if they are being delivered.

**Scope:** Source project and its existing controls; no engine migration or broad visual redesign.

**Done when:** Another developer can reproduce startup, generate, paint, orbit, survey, undo/redo, save/reload, and export/import from the written steps. Failures are recorded with concrete reproduction and source symbols. The performance record uses unclamped elapsed time, not the current HUD FPS value.

## Phase B — Make world editing and descent dependable

**Work:** Address the highest-priority verified defects in the issue register. Retain a valid surface during edit rebuilds, define terrain/camera clearance against available triangles, improve silhouette picking, reconcile biome override thresholds, and make save failures visible. Use targeted regressions for each behavior changed.

Then improve expensive paths: spatially restrict stroke evaluation, invalidate affected tiles rather than all caches, maintain stable coarse fallbacks, and add measured work budgets. Move pure geometry sampling into workers when profiling justifies it, with revision IDs and cancellation rather than an unbounded worker queue.

**Done when:** Repeated paint/undo and fast descent do not expose whole-world gaps; navigation and picking agree with visible terrain at the supported detail level; saves remain compatible or follow a documented migration; sustained travel does not accumulate unbounded memory or pending work. Record unresolved limits rather than calling the scene fully seamless on appearance alone.

## Phase C — Embodied bird exploration

**Work:** Add one clearly visible bird with third-person chase camera, flap/glide/bank states, accessible controls, and takeoff/landing. Use the current world coordinates and stable terrain definition. Keep the survey camera as a diagnostic mode if useful.

Create or obtain an appropriately licensed model and animations, record asset source and scale, and optimize it for the web runtime. A self-contained procedural prototype avatar may prove controls, but the user-facing milestone should have readable embodiment and movement.

**Done when:** The player can choose a location from God view, fly through its actual landscape, approach a valid landing area, and return to God view with an understandable location. Flight cannot outrun collision/terrain readiness unsafely. Models and animations do not change the world definition or save identity.

## Phase D — Walking animal and grounded interaction

**Work:** Add one quadruped, local physics/collision integration, grounded locomotion, slopes, obstacle response, and safe bird/animal transitions. Choose the physics implementation deliberately and document units, local frames, collider lifetime, origin adjustments, and fixed-step timing.

**Done when:** The player can walk beneath trees and over the same terrain seen from above, cross patch and cube-face boundaries, and switch forms near coasts and cliffs without burial, unsupported falling, or unexplained distant relocation. Ground collision and terrain edits update coherently.

## Phase E — Persistence and world management

Some save reliability work belongs in Phase B; this phase expands the product surface.

**Work:** Add named slots, autosave with failure reporting, recoverable snapshots, bookmarks, player/form position, world time, and a generator-compatibility strategy. Retain portable imports and exports. Distinguish renderer cache files from durable authored data.

**Done when:** A user can create two worlds, reopen either intentionally, recover a prior complete save after interruption, and resume near a saved landmark. Opening a v1 world either reproduces its expected geography or clearly enters a tested migration. A new generator never silently replaces existing work.

## Phase F — Richer environments

**Work:** Add biome variety, geographic composition, distant forest representation, audio, and coherent regional features. Design a drainage/basin system before relying on procedural rivers; define localized terrain representation before extensive caves. Keep weather presentation separate from consequential erosion or ecology unless the latter is explicitly implemented.

**Done when:** New content makes exploration more distinctive while respecting established generation, traversal, save, and performance contracts. Geographic connections remain coherent at tile boundaries and after edits.

## Phase G — Desktop delivery

**Work:** Select and implement a desktop wrapper/build process after the browser baseline is stable. Define supported OS targets, save location, export/import behavior, update strategy, packaging dependencies, and installer testing. Preserve the ability to debug the Three.js runtime independently.

**Done when:** A clean target computer can install or open the produced desktop artifact, launch the game without a development environment, save and reopen worlds, and recover/export them. Merely wrapping a page or providing a source ZIP is not proof of a finished desktop release.

## First full gameplay acceptance journey

1. Start from an ocean canvas on the 100 km-radius world.
2. Paint a distinctive island and raise a recognizable ridge.
3. Establish a forest and mark a destination from orbit.
4. Descend as a bird to that same destination.
5. Land and walk through the corresponding forest.
6. Return to God mode and alter a small feature.
7. Save, close the game, reopen it, and revisit the same altered place.

The evidence should include the saved fixture, geographic landmarks or stable IDs, before/after captures, console state, and measured performance conditions. Passing this journey is more meaningful than adding many unrelated god powers.

## Per-change handoff record

For each milestone or substantial change, record the user-visible result, relevant source files/symbols, compatibility impact, test commands and outputs, browser evidence, performance conditions, and remaining issues. Update the scope matrix so planned work cannot be mistaken for completed work. Keep the next action concrete enough for another agent to resume without reverse-engineering the chat.
