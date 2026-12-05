# Living Planet — Complete Agent Handoff

**Game baseline:** v0.1.0 · **Handoff edition:** 1 · **Prepared:** December 5, 2026  
**Owner:** Sal · **Approved direction:** Three.js, one 100 km-radius planet, eventual downloadable PC game.

Sal's assessment of the existing build: **“THIS IS A SOLID PROTOTYPE!”** His current request is to package the project and its documentation for another agent. The runtime source in `project/` is preserved byte for byte from the supplied source ZIP. This handoff adds documentation, examples, verification tools, and the exact pinned Three.js distribution.

## What to open first

1. Read [NEXT_AGENT_PROMPT.md](NEXT_AGENT_PROMPT.md) for the concise continuation brief.
2. Read [AGENTS.md](AGENTS.md) for project-specific working guidance.
3. Read [the current scope](docs/01-PRODUCT-VISION-AND-SCOPE.md) and [setup guide](docs/02-SETUP-AND-OPERATIONS.md).
4. Inspect [the architecture](docs/03-ARCHITECTURE.md), then the actual files in `project/src/`.
5. Read [known issues](docs/09-KNOWN-ISSUES.md) and [testing requirements](docs/10-TESTING-AND-ACCEPTANCE.md) before promising new features or performance.

The combined `Living-Planet-Handoff-Guide.md` is a convenient single-document reading copy. The individual documents and actual code remain the precise references.

## Fastest local start

From this folder, with Node.js and npm available:

```sh
cd project
npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
npm start
```

Open `http://localhost:5173` in a desktop browser with WebGL enabled. The offline install uses the supplied official npm package and does not need an internet download. It still requires Node.js/npm to be installed on the destination computer. The source advertises Node 18+; the handoff checks use the runtime recorded in `verification/`.

Run existing tests from `project/`:

```sh
npm test
```

From the handoff root, check the package and sample worlds:

```sh
node tools/verify-handoff.mjs
node tools/check-examples.mjs
```

## What is actually here

| Folder or file | Purpose |
|---|---|
| `project/` | Canonical editable source recovered from the original ZIP; vanilla JavaScript ES modules |
| `prototype/Living_Planet_v0.1.html` | Original combined HTML prototype; imports Three.js from a CDN |
| `prototype/Living_Planet_Offline.html` | Repackaged single-file build with the same game code and embedded pinned Three.js module; see verification status |
| `vendor/three-0.160.1.tgz` | Complete official pinned Three.js npm distribution for offline installation |
| `docs/` | Product requirements, engineering documentation, controls, limitations, acceptance tests, roadmap, provenance, and extension contracts |
| `schemas/` | Documented v1 save schema; runtime validation remains authoritative |
| `examples/` | Three newly created example world files, not previously saved personal worlds |
| `tools/` | Package verification, sample validation, and repeatable standalone-build utilities |
| `verification/` | Recorded checks, versions, outputs, and limits of verification |
| `references/` | Original user-provided planet image and historical planning document |
| `originals/` | Untouched source ZIP and separately supplied README/HTML variants |
| `MANIFEST.json` | File sizes and SHA-256 digests; excludes itself |

## Current functionality in one paragraph

The prototype defines a sphere with a fixed radius of **100,000 meters**. It supports an ocean canvas, seeded terrain generation, land/ocean/height/biome painting, sea-level and sunlight controls, God/orbit view, a height-following survey camera, procedural nearby conifer trees, undo/redo, one manual local save slot, and JSON import/export. It uses an adaptive cube-sphere mesh and camera-relative positioning. This is the starting point the user wants preserved and extended.

## Current boundaries

There is no bird avatar, walking-animal controller, rigid-body collision, background worker generator, autosave, world-slot library, bookmarks, water simulation, river system, cave system, dynamic ecosystem, or packaged desktop installer. There is no TypeScript, Vite, React, Rapier, or WebGPU implementation in this baseline. These appeared in earlier planning but are not dependencies of the delivered source.

The nine existing world-model tests pass in this handoff environment. Read `verification/VERIFICATION-REPORT.md` for the exact additional checks and browser/rendering limits. The user's positive assessment is valuable feedback, but does not establish hardware-independent performance or formal acceptance of every edge case.

## Recommended first continuation task

Establish a reproducible browser baseline on named hardware, preserve the user's world and visual direction, fix verified defects in place, then improve terrain continuity, editing responsiveness, and save reliability before adding the first bird controller. Keep the current 100 km radius unless Sal asks to change it.
