# Paste this into the next agent

You are continuing **Living Planet**, a Three.js world-creation and exploration game for Sal. The attached `Living-Planet-Agent-Handoff` package contains the actual source, the accepted prototype, documentation, original inputs, sample saves, verification records, and the original pinned Three.js dependency.

Sal called this **a solid prototype** and wants to continue from it. Treat the existing experience as the baseline. Read `START_HERE.md`, `AGENTS.md`, `docs/01-PRODUCT-VISION-AND-SCOPE.md`, `docs/02-SETUP-AND-OPERATIONS.md`, `docs/09-KNOWN-ISSUES.md`, and `verification/VERIFICATION-REPORT.md` before changing code.

## Confirmed direction

- Keep **Three.js** and a **100 km radius** world (`RADIUS = 100000` meters).
- The eventual delivery target is a downloadable PC game. The current artifact runs in a browser; desktop packaging is pending.
- The player paints continents and oceans, sculpts terrain, and establishes procedural biomes and forests.
- The planet seen from orbit must be the same world explored close to the ground.
- The long-term forms are God, bird, and walking animal, with world saving and creative tools.
- The supplied reference image establishes a lush, atmospheric, stylized natural world. Preserve the clear, compact UI and the user's existing work.

## Actual baseline

`project/` is canonical. It is vanilla JavaScript ES modules, with Three.js **0.160.1**, a tiny Node HTTP server, and nine Node world-model tests. It is not yet TypeScript/Vite/React or an Unreal project. The old Unreal and larger-radius proposals in `references/Original-Planning-Document.md` are historical and superseded.

Implemented: ocean canvas; seeded globe terrain; land, ocean, raise, lower, forest, grass, desert, and snow brushes; sea and sun controls; orbit camera; height-following free survey; deterministic nearby conifers; undo/redo; one manual browser-local save; JSON import/export.

Pending: bird and animal bodies/controllers, physical collision, workers, autosave/recovery, world slots/bookmarks/player-position persistence, coherent rivers, caves, ecosystems, and desktop packaging. Read the known-issues register; code-level tests do not prove rendered terrain or performance.

## Start work

1. Verify package integrity with `node tools/verify-handoff.mjs` from the handoff root.
2. Enter `project/`; install using the bundled archive:

   ```sh
   npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
   npm test
   npm start
   ```

3. Open the local game, inspect actual rendering, and exercise generate, paint, rotate, zoom, survey, undo/redo, save/reload, and import/export. Record browser, hardware, settings, screenshots, console errors, and real frame times.
4. Preserve/export any user save before changes. Separate confirmed defects from static risks. Prioritize terrain/camera safety, responsive editing, stable tree identity, and reliable saving.
5. Follow `docs/11-DEVELOPMENT-ROADMAP.md` and the extension contracts. Make focused improvements to the existing source rather than replacing the project with a fresh scaffold. Do not silently upgrade Three.js or alter the generator without testing save compatibility.
6. Regenerate distributable HTML with the included build utility after source changes. Keep original artifacts as historical references; do not edit only the combined HTML and let the source drift.
7. Return the working build, exact changes, evidence of testing, and material remaining limitations. Distinguish features coded from features visually verified and measured.

The first full gameplay milestone remains: **paint an island, raise a forested ridge, choose it from orbit, fly down, land and walk, change something, save, restart, and revisit the identical place.** Extend the current prototype toward that outcome.
