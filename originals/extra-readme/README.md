# Living Planet — World Forge 0.1

A first Three.js planetary sandbox, not a finished game. One scene and one world-coordinate terrain field, with a fixed 100,000 m radius at base sea level (125,663.7 km² surface, 628.3 km circumference). Source is vanilla ES modules; Three.js is pinned to 0.160.1 for reproducibility.

## Run on your PC or Mac

1. Install Node.js 18 or newer.
2. Extract the ZIP and open a terminal in `living-planet`.
3. Run `npm install` once (requires internet).
4. Run `npm start` and open http://localhost:5173.

For a quick trial without Node.js, open the separate `Living_Planet_v0.1.html` file in a WebGL-capable desktop browser. It imports the pinned Three.js module from a public CDN, so internet access is required. The full project uses a locally installed library and does not require a CDN after installation. This is not an Electron installer yet.

## First play session

- The initial world is ocean-covered. Paint Land to build continents; Generate creates a new seeded starting planet. Blank ocean clears terrain (undoable).
- Select a brush, adjust its radius and strength, and click or drag on the globe. Release the pointer to commit the stroke. Forest, grass, desert and snow change exposed land biomes; they do not create land by themselves.
- Scroll or use +/- to zoom. Right-drag, Shift-drag, or the Rotate / pan tool turns the globe. Alt-click a point on the globe or click Explore to enter the survey camera.
- Explore: drag to look, WASD / arrow keys to move, Q/E to descend/ascend, Shift for boost, scroll or +/- for altitude. On narrow screens, on-screen movement buttons appear. God view returns to orbit.
- Save stores one named planet in the browser's local storage. Export downloads portable versioned `.planet.json` files; Import reopens those files. Export is preferable for backups. Undo/redo records up to 35 editing actions in memory; it is not persisted across restarts.

## Architecture

- `src/world.mjs`: authoritative meter-scale spherical field, seeded fractal terrain, authored spherical brush strokes, biome and sea-level evaluation, versioned save validation, fixed tree-placement grid.
- `src/game.mjs`: Three.js rendering, 6-face cube-sphere quadtree terrain patch selection, incremental mesh generation and cache, skirts at LOD boundaries, floating camera-relative origin, atmosphere and stars, deterministic near-surface instanced trees, orbit and free-flight survey cameras, UI bindings.
- `src/style.css` and `index.html`: compact DOM HUD, editing panel, responsive input surfaces.
- `tests/world.test.mjs`: node tests for radius, paint edits, locality, seed determinism, face and LOD coordinate consistency, save integrity and tree identity.
- `server.mjs`: minimal local HTTP development server.

## Verification and current limitations

Run `npm test` for nine independent world-engine tests. All nine passed in the authoring environment. Both modules also passed `node --check`. Three.js was not available locally and external dependency downloads were blocked, so actual WebGL startup, screenshot quality, pointer behavior, performance, terrain streaming, and save UI have not been end-to-end playtested. The browser dependency-error screen was tested independently. The code is a prototype, not a validated release.

- Survey is a free camera, not yet a modeled bird or walking animal. Height is sampled from the spherical field; there is no rigid-body physics or obstacle collision.
- Terrain meshes are incrementally generated on the main thread; there is a bounded patch cache and stable terrain function, but no worker streaming or performance benchmarks yet. Patch skirts reduce seams, but visual crack handling still requires testing.
- Ocean is a colored sea-level surface rather than a fluid simulation. Clouds, rivers, caves, weather, and ecological simulation are deferred.
- Nearby forests use stylized procedural conifers; orbit shows biome color, not literal trees. No persistent single-tree editing yet.
- Paint edits apply on release, invalidate mesh caches, and are capped at 1,600 dabs. Future work: spatial indexing, per-tile dirty regions and undo journals.
- Save persists the world seed, generation flag, elevation and biome strokes, sea level, and name; it does not persist camera, sunlight, undo history, or character state yet. Browser local storage can be cleared or unavailable; exported files are the durable backup.

## Next milestones

1. Install dependencies and playtest the globe on actual hardware. Measure orbit, descent, seams, dense forest, repeated edit, and restart behavior.
2. Improve continuous LOD transitions, worker generation, and terrain/vegetation performance. Validate close-range ground height against visible triangles.
3. Add a bird avatar with chase camera, movement, flight mechanics, and landing; then a walking animal with local physics and terrain collision.
4. Extend persistence with bookmarks, player position, world slots and snapshots. Package a desktop build only after stable browser QA.
