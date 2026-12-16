# Contributing to Living Planet

Continue the existing Three.js prototype and preserve the user's authored worlds. Start with [AGENTS.md](AGENTS.md), [START_HERE.md](START_HERE.md), the [current scope](docs/01-PRODUCT-VISION-AND-SCOPE.md), [architecture](docs/03-ARCHITECTURE.md), [known issues](docs/09-KNOWN-ISSUES.md), [extension contracts](docs/12-EXTENSION-CONTRACTS.md), and [verification report](verification/VERIFICATION-REPORT.md).

## Work from the canonical source

- Make game changes in `project/`. Pure world code lives in `src/core.mjs`, `src/v1.mjs`, `src/grid.mjs`, `src/gen2.mjs`, `src/world.mjs`, `src/terrain-core.mjs`, `src/terrain-material.mjs`; terrain orchestration/worker in `src/terrain.mjs`/`src/terrain.worker.mjs`; procedural assets in `src/tree-assets.mjs`/`src/bird-assets.mjs`; pure bird physics in `src/bird-flight.mjs`; browser shell in `src/game.mjs`. Keep pure modules (`world`/`terrain-core`/`bird-flight`/etc.) free of Three.js/DOM imports.
- Keep the base radius at **100000 metres** unless the owner explicitly changes the requirement. Preserve one geographic definition across views/workers.
- Preserve deterministic terrain/tree identity across visit order, worker completion order, and render detail. Keep saved state (canonical v2 world, grid, strokes) independent of disposable Three.js objects.
- Keep the documented local launch path working (no build step; module Web Workers). Pin and explain dependency changes; do not silently replace the engine, generator, or tooling.
- Preserve `originals/` and `prototype/Living_Planet_v0.1.html` as historical baseline artifacts. Generate standalone HTML from source (never edit combined HTML as the primary source).
- On this Windows workspace Node may not be on PATH: use `C:\Users\sal\.unsloth\node\node.exe` (Node 24.18.0 used for v2 checks).

Use a focused branch for substantive improvements, inspect existing state before editing, and keep commits reviewable. Avoid committing `node_modules/`, local saves, QA screenshots/profiles, credentials, logs, or editor caches. Example worlds in `examples/` are explicit test fixtures, not personal saves.

## Protect saves, generators, and versions

- **Generator 1 is locked.** `project/src/v1.mjs` preserves original v0.1 field, colour, biome thresholds, and tree rules. Do not change its semantics; `tests/v1-golden.test.mjs` + `v1-golden.json` must keep passing bit-identically (within the stated tolerance).
- Three version numbers are independent: save format (`VERSION = 2`), generator (`GENERATOR = 2`), application release (`package.json` 0.5.0). Changing generator-2 detail/climate/colour/tree/stroke formulas alters existing grid saves; bump generator/format and add migration/compatibility tests instead of silently reinterpreting old worlds. Changing `grid.mjs` encoding/topology affects the save contract; use the validator and update `schemas/planet-v2.schema.json` deliberately.
- `validateWorld` requires radius 100000, seed 0–4294967295, ≤1600 dabs, v2 generator/settings/grid consistency, and normalizes imported directions (unit vectors stay bit-identical). Keep v1 input canonicalisation intact.
- Save writes `living-planet-world-v2`; startup falls back to reading `living-planet-world-v1` and backs up corrupt raw text to `<key>-backup`. Preserve portable JSON import/export and visible failures. Changing browser origin/port changes which localStorage slot is visible.
- Only run `tools/refresh-manifest.mjs` for a deliberate new release snapshot; do not refresh checksums to hide unexpected changes.

## Verify the behavior you change

From the repository root (add `& 'C:\Users\sal\.unsloth\node\node.exe'` where Node is not on PATH):

```sh
npm --prefix project test                # node --test tests/*.test.mjs (73 tests observed, 8 files)
node tools/check-examples.mjs
node tools/browser/smoke.mjs             # headless Chrome startup smoke
node tools/qa/worldgen-playthrough.mjs   # 50-check end-to-end scenario incl. bird flight (SwiftShader)
```

Syntax checks: `node --check project/src/<module>.mjs` for every module and `project/server.mjs`.

Add a targeted regression test when it covers a concrete behavioral risk (grid seam/encoding, stroke index equality, biome threshold, save migration/recovery, dirty-cap bounds, shader/data agreement, worker payload validation). Rendering, input, camera, storage UI, and movement changes also require a real browser session. Use the CDP harness for repeatable checks, and record browser/hardware for manual sessions. SwiftShader software WebGL is useful for correctness/console/storage checks but is not a hardware performance benchmark; the HUD FPS is informational only.

Report checks that were not run. Distinguish code inspection, unit tests, automated browser runs, visual/manual observation, and performance measurement.

## Regenerate standalone HTML

After installing the pinned dependency, from the repository root:

```sh
node tools/build-standalone.mjs --mode=cdn
node tools/build-standalone.mjs --mode=offline
```

The builder now bundles the multi-module graph into a registry, bundles the terrain worker separately and exposes it as `globalThis.__LP_WORKER_SOURCE__` (consumed by `TerrainManager`'s default worker factory via Blob URL), and embeds CSS. It protects `prototype/Living_Planet_v0.1.html`; default outputs are `prototype/Living_Planet_Rebuilt.html` and `prototype/Living_Planet_Offline.html` (offline requires pinned Three rev 160; accepts `--three=...`, `--out=...`). It intentionally fails on unsupported import/export syntax or unknown bare imports. Verify any build in a browser (including worker startup or fallback) before calling it a working distribution. Current v0.5.0 builds (CDN 382,339 bytes / offline 1,799,391 bytes, 2026-12-15) were headless-smoke-tested: over HTTP they boot with 4 workers and no console errors, including Bird mode in the offline build; direct `file://` opens fell back to main-thread terrain (0 healthy workers), so prefer HTTP serving or fix/retest that path.

## Maintain the handoff record

`MANIFEST.json` records the handoff edition-5 snapshot (game 0.5.0, 2026-12-15). Run `node tools/verify-handoff.mjs` to check every listed file. For a future handoff release, preserve this snapshot in Git, update process/version/evidence, verify, then run `tools/refresh-manifest.mjs` to record the new snapshot.

Update affected guides (scope, architecture, world generation, rendering, saves, controls, provenance, known issues, testing, roadmap, contracts), known issues statuses, version notes, schemas, and examples when functionality changes. `Living-Planet-Handoff-Guide.md` is a legacy v0.1 reading copy; the individual docs are authoritative for v2. Historical verification records remain evidence of checks actually performed at that time; append new sections rather than rewriting history.

## Describe the change for review

Explain the player-facing problem, resulting behavior, source changes, save/generator compatibility, checks run and outcomes, browser/performance evidence with environment, and material remaining limitations. Include reproduction steps for fixes and concrete acceptance steps for new features.

Preserve asset provenance and third-party notices. Adding an asset or dependency does not grant permission to relicense the project's own code.
