# Bird Flight Implementation Plan

> **For agentic workers:** execute task-by-task in order, writing each test before code (TDD). Steps use checkboxes.

**Goal:** Add a fully procedural, physically simulated Bird flight mode to Living Planet in Three.js.

**Architecture:** A pure JS flight physics module (`bird-flight.mjs`) owns planet-centred state and forces; a Three.js rig module (`bird-assets.mjs`) owns the procedural raptor and its animation; `game.mjs` glues mode switching, input, chase camera, tree streaming and HUD to both. UI additions live in `index.html`/`style.css`.

**Tech Stack:** Vanilla ES modules, Three.js 0.160.1, node:test, zero-dependency CDP QA harness, custom standalone bundler.

**Spec:** `docs/superpowers/specs/2026-12-15-bird-flight-design.md`

## Global Constraints

- Fixed 100,000 m planet radius; no world-generation formula, save schema, storage key or `v1.mjs` change.
- No new dependencies; all bird/UI assets procedural and embedded for offline standalone builds.
- Existing DOM IDs/controls and 39-check playthrough + 54 unit tests must stay green.
- Flight state is ephemeral, never persisted.
- Version bump to 0.5.0 / handoff edition 5 after verification.

## Review Focus

- Resuming after tab blur/hidden: keys cleared, dt clamped, no giant position jump.
- Terrain callback throwing or returning bad values must not corrupt state.
- Typing in inputs must never enter flight controls; leaving Bird restores panel/buttons/view class.
- World replace/import/undo during Bird must exit cleanly and rebuild trees.
- High-speed dive/ground contact must never tunnel below the sampled surface.

---

### Task 1: Pure flight physics (`project/src/bird-flight.mjs`)

**Files:** Create `project/tests/bird-flight.test.mjs`, `project/src/bird-flight.mjs`.

**Interfaces:** `createBirdFlight({direction, forward, altitude, speed})`, `bird.step(dt, {pitch,bank,flap,tuck,brake}, {surface, seaLevel})`, `bird.telemetry()`, `bird.reset(opts)`, exports `BIRD_LIMITS`, `airDensity(elev)`, `aeroCoefficients(alpha, opts)`, `createBirdFlight`.

- [ ] Write 12 failing tests: gravity, glide, flap thrust, climb, low-speed stall+recovery, banked turn/auto-level, dive/tuck speed, aero curve/drag split, thin air, terrain collision/no tunnel, invalid input atomicity, determinism/orientation/poles.
- [ ] Run tests → fail module-not-found.
- [ ] Implement SI force model with substeps ≤1/120 s, contact snapping and telemetry.
- [ ] Run `node --test tests/bird-flight.test.mjs` → all pass; tune constants if needed.

### Task 2: Procedural Three.js raptor (`project/src/bird-assets.mjs`)

**Files:** Create `project/tests/bird-assets.test.mjs`, `project/src/bird-assets.mjs`.

**Interfaces:** `getBirdAssets()`, geometry builders (`buildBirdBodyGeometry`, `buildBirdHeadGeometry`, `buildBirdBeakGeometry`, `buildBirdFeetGeometry`, `buildBirdTailGeometry`, `buildBirdWingGeometry(side)`), `createBird()` → `{ root, parts, update(anim), updateWings(anim), triangleCount, dispose() }`.

- [ ] Write 5 failing tests: cached materials/assets, volumes, mirrored wings/span/primaries, tail/feet, rig hierarchy/flap/glide/tuck/brake/dispose.
- [ ] Implement deterministic vertex-coloured geometry helpers and rig.
- [ ] Run `node --test tests/bird-assets.test.mjs` → pass.

### Task 3: UI assets and HUD (`index.html`, `style.css`)

- [ ] Add bird icon symbol, top-bar `#bird` button, `#flight-hud` instruments, `#stall-banner`, `#bird-pad`, labels `World forge · 0.5`.
- [ ] Style glass HUD, stall banner, bird pad; keep mobile 390×780 non-overlapping.
- [ ] Verify existing selectors unchanged (script in browser).

### Task 4: Game integration (`project/src/game.mjs`)

- [ ] Import flight + rig modules; create rig/scene, state, mode transitions, spawn/exit/respawn, input mapping, chase camera, terrain/tree streaming in bird, HUD updates, crash/relaunch, debug telemetry.
- [ ] Ensure world replacement/hidden-tab/blur/typing/scroll suppression behave.
- [ ] Run unit suite, smoke `--new-ui`, visual-review; inspect screenshots; fix visual/runtime issues.

### Task 5: QA scripts, docs, standalone, deploy

- [ ] Extend `tools/qa/worldgen-playthrough.mjs` and `tools/qa/visual-review.mjs` with Bird checks/screenshots; run both green.
- [ ] Update docs/version notes/verification report and manifest (0.5.0, edition 5); rebuild standalone CDN + offline; deterministic rebuild check.
- [ ] Verify `tools/verify-handoff.mjs`, `tools/check-examples.mjs`, commit, merge to `main`, push, wait CI/Pages green, live smoke on GitHub Pages, report.
