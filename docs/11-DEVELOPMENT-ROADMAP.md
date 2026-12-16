# 11 — Continuation roadmap and definition of done

The product target remains a downloadable PC game built on Three.js with a fixed 100 km-radius planet, preserving the approved creator/explorer experience and existing v1 worlds. This roadmap tracks what world generation v2 (v0.4.0) and bird flight (v0.5.0, 2026-12-15) delivered and what remains.

## Phase A — Establish and protect the baseline — **partially complete**

**Delivered in v2:** pinned Three.js 0.160.1 and offline install path retained; source syntax/test commands documented; zero-dependency browser QA harness (`tools/browser/`) with startup smoke + full software-WebGL playthrough covering boot, generation, painting, undo/redo, explore, save/reload, legacy v1 migration, import/export, corrupt-save recovery, and mobile layout; screenshots/reports saved under `QA_TMP_DIR`; generator-1 golden fixtures guard v1 fidelity; baseline archives (`originals/`, `prototype/Living_Planet_v0.1.html`, edition-1 verification records) preserved.

**Remaining:** recorded baseline on named GPU hardware and mainstream browsers (real frame times, memory, visual review of the gen2 shader, lakes/rivers, and tree transitions); manual human playthrough; run full QA on regenerated v2 standalone CDN/offline HTML over HTTP and resolve the `file://` worker fallback (builds were smoke-checked in headless Chrome); update the remaining legacy v1 schema prose. `MANIFEST.json` is refreshed for handoff edition 5 (game 0.5.0) and the UI header reads "World forge · 0.5"; visual review now includes bird glide/flap/bank/close-up shots.

## Phase B — Make world editing and descent dependable — **partially complete**

**Delivered in v2:** persistent old terrain during rebuilds via pending→active revision swap; dirty-cap tile reuse; module-worker terrain meshing and tree-patch evaluation with bounded main-thread fallback; spatial stroke bucket index; terrain-first picking; single 0.05 biome threshold and sea-relative Land/Ocean targets in generator 2; normalized imported directions; unclamped FPS timing; visible corrupt-save backup/restore toast; analytic normals; generator-2 per-fragment colour material; interpolated fast-drag strokes.

**Remaining:** physical/visual ground clearance and collision contract (LP-03 — sampled height is not triangle collision; survey can pass through trees); land reliably with destination readiness; cross-face/LOD seam and transition polish (geomorph/hysteresis, normal/edge validation, tree pop/impostors); hardware performance budgets and close-range selection/cache tuning (LP-04/LP-11), including further checking survey settle/tree-request timing on hardware; polar heading transport (LP-10); automatic WebGL context recovery or graceful shutdown (LP-13); optional dynamic hydrology if painted terrain should ever create rivers (not delivered).

## Phase C — Embodied bird exploration — **flight delivered (v0.5.0); landing & weather remain**

**Delivered in v0.5.0:** third-person bird mode entered from God/Explore; procedural 1,980-triangle Three.js raptor (lofted body/head, hooked beak, eyes, talons, banded tail, layered feather wings; shoulder/elbow pivots for flap/glide/tuck/brake pose); pure deterministic SI flight model (gravity, lift/drag/stall, flap thrust, tuck dive, air brake, altitude-thinned air, 60° banked turns with 1/cosφ load, stability-augmented lift trim); chase camera (aspect-aware distance, bank roll, speed FOV, terrain clearance); flight HUD, stall banner, desktop help, keyboard/mouse/touch controls and mobile flight pad; sampled terrain/water impact + splash toast + 1.35 s auto-relaunch; Esc/God handback and world-replace exit; full unit/browser QA evidence. Keep survey camera as diagnostic.

**Remaining:** landing/perching and takeoff transitions with validated landing surfaces; triangle/tree collision; wind, thermals, ridge lift and gusts; named-hardware frame-time/streaming tuning in dense forest (SwiftShader can reach ~1 fps); saved bird position if the product wants persistent re-entry; richer raptor model/close-up polish.

**Done when:** player can choose a location from God view, fly through the actual landscape, approach a valid landing area (waiting for `stats.resolved`/terrain readiness and collision), and return to God view with understandable location; flight cannot outrun collision/terrain readiness unsafely; models/animations do not alter world definition or save identity.

## Phase D — Walking animal and grounded interaction — not started

**Work:** quadruped, local physics/collision integration (choose physics deliberately; document units, local frames, collider lifetime, floating-origin handling, fixed-step timing), grounded locomotion on slopes, obstacle response, safe bird/animal transitions, interaction with terrain edits.

**Done when:** player can walk beneath trees and over the same terrain seen from above, cross patch and cube-face boundaries, and switch forms near coasts/cliffs without burial, unsupported falling, or unexplained relocation. Ground collision and terrain edits update coherently.

## Phase E — Persistence and world management — **partial**

**Delivered in v2:** save format version 2 with explicit `generator` and `settings`; baked grid encoding in saves; `living-planet-world-v2` key with `living-planet-world-v1` fallback migration; corrupt-save raw backup key and visible boot toast; 2.5 MB import limit; generator-1 compatibility strategy (locked evaluator + golden tests + automatic canonicalization).

**Remaining:** named slots/world library; autosave with failure reporting and previous-good snapshot rotation; restore-from-backup UI; multi-tab/conflict handling; bookmarks, player/form position, world time; grid-decode error handling in import; snapshot memory optimization; schema/UI limit alignment.

## Phase F — Richer environments — **partial (world generation v2 + procedural bird delivered)**

**Delivered in v2:** generator 2 with exact seed, land fraction target, three styles (continents/archipelago/highlands), domain-warped continents, clustered mountain belts, calibrated land share, thermal erosion, priority-flood hydrology, stream-power carving, lakes and rivers baked into the global grid; procedural detail with inland-water damping; latitude/temperature/moisture climate with simplified rain shadow; six continuous-weight land biomes (snow/tundra/desert/savanna/forest/grass) plus shore/ocean/lake; blended palette with smooth per-fragment rendering; canopy-density-modulated forest colour and occupancy; spatial stroke index; worker terrain/tree pipeline.

**Remaining:** world generation still blocks the main thread during bake (move to worker/cancellable job if needed); grid resolution (~1.56 km at n=128) limits river/lake detail and finer n is not exposed in UI; no dynamic hydrology/erosion after edits, weather, or climate simulation; no ecological simulation, audio, weather/thermals/wind, or ground creatures; caves/overhangs need a non-heightfield representation; distant canopy proxies remain absent and bird flight contact is sampled-surface only.

## Phase G — Desktop delivery — not started

**Work:** choose/implement desktop wrapper and build/signing/update process after browser baseline stable. Define supported OS targets, save locations, import/export behavior, update strategy, packaging dependencies, installer tests. Preserve ability to debug Three.js runtime independently.

**Done when:** a clean target computer can install/open the artifact, launch without a dev environment, save/reopen worlds, and recover/export them. A source ZIP or single HTML file is not a finished desktop release.

## First full gameplay acceptance journey (still ahead)

1. Start from an ocean canvas on the 100 km-radius world (or Generate a v2 world).
2. Paint a distinctive island and raise a recognizable ridge; optionally generate with chosen seed/land/style.
3. Establish a forest and mark a destination from orbit.
4. Descend as a bird to that same destination.
5. Land and walk through the corresponding forest.
6. Return to God mode and alter a small feature.
7. Save, close the game, reopen it (or reload the browser), and revisit the same altered place.

Current progress toward it: steps 1–4 (God/Explore selection and Bird flight; landing required for step 5), and 6–7 at browser-save level work; step 5 (land + walk) awaits landing collision and walking-animal work. Evidence should include saved fixture, landmarks/stable IDs, before/after captures, console state, and measured performance conditions.

## Per-change handoff record

For each milestone or substantial change, record user-visible result, source files/symbols, compatibility impact (format/generator), test commands and outputs, browser evidence with environment (hardware vs SwiftShader), performance conditions, and remaining issues. Update the scope matrix so planned work cannot be mistaken for completed work. Keep the next action concrete enough for another agent to resume without reverse-engineering the chat.
