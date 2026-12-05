# Contributing to Living Planet

Continue the existing Three.js prototype and preserve the user's authored worlds. Start with [AGENTS.md](AGENTS.md), [START_HERE.md](START_HERE.md), the [current scope](docs/01-PRODUCT-VISION-AND-SCOPE.md), [known issues](docs/09-KNOWN-ISSUES.md), and [verification report](verification/VERIFICATION-REPORT.md).

## Work from the canonical source

- Make game changes in `project/`. `src/world.mjs` owns durable geography and validation; `src/game.mjs` adapts that world to rendering, interaction, and browser storage.
- Keep the base radius at **100000 meters** unless the owner explicitly changes the requirement. Preserve the same geographic definition across orbit and ground views.
- Preserve deterministic terrain and tree identity across visit order and render detail. Keep saved state independent of disposable Three.js objects.
- Keep the documented local launch path working. Pin and explain dependency changes; do not silently replace the engine, generator, or tooling.
- Preserve `originals/` and `prototype/Living_Planet_v0.1.html` as baseline artifacts. Build current HTML exports from source rather than editing them separately.

Use a focused branch for each substantive improvement, inspect the existing repository state before editing, and keep commits reviewable. Avoid committing `node_modules/`, local saves, credentials, logs, or editor caches. The starter worlds in `examples/` are explicit test fixtures, not personal saved worlds.

## Protect saves and version behavior

Export existing worlds before changing generation or persistence. The v1 format and limits are documented in [Saves and file formats](docs/06-SAVES-AND-FILE-FORMATS.md); runtime validation remains authoritative.

Changing the seed algorithm, terrain field, brush interpretation, coordinates, or tree placement can change an existing world even when its JSON still parses. Document that effect, add an explicit compatibility strategy or tested migration when needed, and use an appropriate version change. Do not treat the application version, save-format version, and generator identity as interchangeable.

Changing the browser origin or port changes the localStorage slot visible to the player. Preserve portable JSON import/export and make save failures visible.

## Verify the behavior you change

From the repository root, run the existing model and fixture checks:

```sh
npm --prefix project test
node tools/check-examples.mjs
```

For source syntax checks:

```sh
node --check project/src/world.mjs
node --check project/src/game.mjs
node --check project/server.mjs
```

Add a targeted regression test when it covers a concrete behavioral risk. Rendering, input, camera, storage UI, and movement changes also require an actual browser session. Follow the [testing and acceptance guide](docs/10-TESTING-AND-ACCEPTANCE.md), record the browser/hardware, and include relevant views, console output, and measured frame times. The HUD FPS display currently clamps long frames and is not a reliable benchmark.

Report checks that were not run. Distinguish code inspection, automated checks, visual observation, and performance measurement.

## Regenerate distributable HTML

After installing the pinned dependency using the [setup guide](docs/02-SETUP-AND-OPERATIONS.md), build from the repository root:

```sh
node tools/build-standalone.mjs --mode=cdn
node tools/build-standalone.mjs --mode=offline
```

The CDN build defaults to `prototype/Living_Planet_Rebuilt.html`; the offline build defaults to `prototype/Living_Planet_Offline.html`. The builder protects the original `Living_Planet_v0.1.html`. Use `--out=/absolute/path/to/new-file.html` for a separate versioned export. Verify any build in a browser before calling it a working distribution.

The builder supports the current two-module arrangement. Additional imports, workers, models, and asset URLs may require a deliberate bundler change; document and verify that change.

## Maintain the handoff record

The current `MANIFEST.json` records handoff edition 1. Run this before altering the baseline to verify the received snapshot:

```sh
node tools/verify-handoff.mjs
```

The checker accepts additional repository files but flags edits to listed files. A mismatch after an intentional source edit is expected; investigate unexpected changes and do not refresh checksums merely to hide them. For a new handoff release, preserve the previous snapshot in Git, update the edition/date/version metadata deliberately, run the appropriate verification, then use `tools/refresh-manifest.mjs` to record that release. Its current metadata identifies edition 1 and must be reviewed when preparing a later edition.

Update affected guides, the scope/status matrix, known issues, version notes, and any changed examples. The consolidated handbook is a reading copy; keep it consistent when preparing another full handoff. Historical verification reports remain evidence of the checks actually performed at that time.

## Describe the change for review

Explain the player-facing problem, the resulting behavior, the relevant source changes, save/generator compatibility, checks run and their outcomes, browser/performance evidence when applicable, and material remaining limitations. Include reproduction steps for fixes and concrete acceptance steps for new features.

Preserve asset provenance and third-party notices. Adding an asset or dependency does not grant permission to relicense the project's own code.
