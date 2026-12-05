# Living Planet · Worldengine

**Paint a planet. Explore the places you create. Save your world.**

Living Planet is a Three.js prototype for creating and exploring a spherical world with a **100 km radius**. Start from an ocean canvas, paint continents and biomes, shape terrain, and descend from God view into the same geography. The long-term goal is a downloadable PC game with bird flight, walking animals, and creative tools.

This repository contains the approved **v0.1.0 prototype** and its complete development handoff. The original eight project files are preserved unchanged; the documentation records what works in the source, what has been checked, and what remains to build.

**New developer or agent?** Start with [START_HERE.md](START_HERE.md), [NEXT_AGENT_PROMPT.md](NEXT_AGENT_PROMPT.md), and [AGENTS.md](AGENTS.md).

## Project at a glance

| | Current baseline |
|---|---|
| World | One sphere, **100,000 meters in radius**; meters are the canonical units |
| Renderer | Three.js **0.160.1**, pinned and included for offline installation |
| Source | Vanilla JavaScript ES modules, HTML, and CSS |
| Development launch | Local Node HTTP server and a desktop WebGL browser |
| Exploration | God/orbit view and a height-following survey camera |
| Persistence | One manual browser-local save slot and portable JSON import/export |
| Future delivery | Downloadable PC game; desktop packaging is pending |

## Run locally

Clone this repository using a GitHub account with access, then open a terminal in the repository root. Install Node.js and npm first. The source declares Node 18+; the environment actually checked during handoff is recorded in the [verification report](verification/VERIFICATION-REPORT.md).

```sh
cd project
npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
npm start
```

Open **[http://localhost:5173](http://localhost:5173)** on the same computer. Keep the terminal running while you play; press Ctrl+C to stop the server.

The install command uses the bundled official Three.js archive, so dependency installation needs no registry download. The game requires working WebGL support. The server binds to `127.0.0.1` and is intended for local development.

For other ports, normal online installation, troubleshooting, and platform-specific shell examples, see [Setup and operations](docs/02-SETUP-AND-OPERATIONS.md).

### Try the existing loop

1. Begin with the ocean canvas or choose **Generate** for seeded terrain.
2. Paint land and a biome, then raise a ridge.
3. Rotate and zoom in God view; use **Explore** or Alt-click to enter survey mode.
4. Inspect the same terrain close to the surface, then return to God view.
5. Save locally and export a JSON backup before closing or changing browser origins.

See [Controls and user flows](docs/07-CONTROLS-AND-USER-FLOWS.md) for the complete input reference. Browser-local saves depend on the browser profile, hostname, and port. Export worlds before switching any of those.

## What is implemented

- Ocean canvas and seeded procedural globe terrain.
- Eight brushes: **land, ocean, raise, lower, forest, grass, desert, and snow**.
- Sea-level and sunlight controls.
- Adaptive cube-sphere terrain and camera-relative positioning.
- God/orbit camera and height-following free survey.
- Deterministic nearby procedural conifer trees.
- Undo/redo, one manual local save slot, and JSON world import/export.

The central design contract is **one geographic source of truth across altitude**: a mountain or forest region seen from orbit must correspond to the place approached on the surface. Terrain continuity, camera clearance, and distant forest representation still have documented limits; see the [known issues](docs/09-KNOWN-ISSUES.md).

### Planned work

Bird and walking-animal avatars/controllers, physical collision, generation workers, autosave/recovery, multiple world slots, bookmarks, richer environments, and desktop packaging are future milestones. Rivers, caves, weather, and ecology are later extensions. The present survey camera does not provide animal movement or obstacle collision.

Follow the [development roadmap](docs/11-DEVELOPMENT-ROADMAP.md) in dependency order: establish the browser baseline, improve editing/descent and save reliability, add bird flight, add a walking animal, expand world management, then package for desktop.

## Visual direction

The supplied reference expresses the intended lush, atmospheric, stylized world. **It is visual inspiration supplied by the user, not a screenshot of this prototype or evidence of implemented graphics.**

<details>
<summary>View the original planet reference</summary>

![Original visual reference: green continents and forests on an atmospheric ocean planet](references/Original-Planet-Visual.png)

</details>

## Documentation

The handoff includes **12 focused guides** and a [consolidated handbook](Living-Planet-Handoff-Guide.md) of approximately 23,600 words.

| Guide | What it covers |
|---|---|
| [01 · Product vision and scope](docs/01-PRODUCT-VISION-AND-SCOPE.md) | Confirmed decisions, scale, current functionality, and intended player experience |
| [02 · Setup and operations](docs/02-SETUP-AND-OPERATIONS.md) | Launching, dependency installation, standalone builds, and troubleshooting |
| [03 · Architecture](docs/03-ARCHITECTURE.md) | Modules, world state, rendering responsibilities, and data flow |
| [04 · World generation](docs/04-WORLD-GENERATION.md) | Terrain fields, seeds, biomes, spherical painting, and vegetation identity |
| [05 · Rendering and cameras](docs/05-RENDERING-AND-CAMERAS.md) | Terrain detail, coordinates, rendering, camera movement, and picking |
| [06 · Saves and file formats](docs/06-SAVES-AND-FILE-FORMATS.md) | Serialization, validation, limits, compatibility, and local persistence |
| [07 · Controls and user flows](docs/07-CONTROLS-AND-USER-FLOWS.md) | Player inputs and creation, exploration, and saving workflows |
| [08 · Provenance and package contents](docs/08-PROVENANCE-AND-PACKAGE-CONTENTS.md) | Original artifacts, file variants, dependencies, and packaging decisions |
| [09 · Known issues](docs/09-KNOWN-ISSUES.md) | Prioritized findings, reproduction targets, risks, and suggested fixes |
| [10 · Testing and acceptance](docs/10-TESTING-AND-ACCEPTANCE.md) | Existing test coverage and manual gameplay/performance acceptance checks |
| [11 · Development roadmap](docs/11-DEVELOPMENT-ROADMAP.md) | Continuation phases and the complete creation-to-exploration milestone |
| [12 · Extension contracts](docs/12-EXTENSION-CONTRACTS.md) | Rules for adding workers, controllers, physics, persistence, and new systems |

Additional entry points: [Contribution guidance](CONTRIBUTING.md), [version notes](VERSION-NOTES.md), [verification evidence](verification/VERIFICATION-REPORT.md), and [sample worlds](examples/README.md).

## Repository map

| Path | Purpose |
|---|---|
| [`project/`](project/) | Canonical editable application; make gameplay changes here |
| [`project/src/world.mjs`](project/src/world.mjs) | Serializable world model, terrain/biome sampling, deterministic placement, and save validation |
| [`project/src/game.mjs`](project/src/game.mjs) | Three.js scene, terrain meshes, vegetation, cameras, editing, and browser persistence |
| [`project/index.html`](project/index.html) / [`project/src/style.css`](project/src/style.css) | Interface markup and styling |
| [`project/server.mjs`](project/server.mjs) | Local development HTTP server |
| [`project/tests/`](project/tests/) | Existing world-model test suite |
| [`prototype/`](prototype/) | Original CDN HTML and separately packaged offline HTML |
| [`docs/`](docs/) | Focused engineering and product guides |
| [`schemas/`](schemas/) / [`examples/`](examples/) | Save schema and three newly created example worlds |
| [`tools/`](tools/) | Standalone builders, example checks, and handoff integrity utilities |
| [`vendor/`](vendor/) | Pinned Three.js archive, dependency metadata, and its license |
| [`verification/`](verification/) | Recorded verification results and evidence limits |
| [`originals/`](originals/) / [`references/`](references/) | Preserved source inputs, visual reference, and historical planning |

The files under `originals/` and the original prototype are historical baselines. Earlier Unreal and 250/1,000 km proposals are **superseded by Three.js and a 100 km radius**. Statements in the preserved handoff about no repository being configured describe the pre-upload snapshot; this `worldengine` repository is the continuation location.

## Tests and verification

From the repository root:

```sh
npm --prefix project test
node tools/check-examples.mjs
node tools/verify-handoff.mjs
```

The original handoff recorded **9 passing world-model tests**, all **8 original project files unchanged**, a successful offline dependency installation, valid example-world round trips, and source/build integrity checks. See the [verification report](verification/VERIFICATION-REPORT.md) for the exact scope and environment.

**A fresh browser/WebGL playtest and hardware performance benchmark were not performed during the documentation handoff.** The separate offline HTML also needs browser startup/rendering verification. CPU tests and the prototype's HUD FPS number do not establish rendered correctness or sustained performance.

`MANIFEST.json` describes the frozen handoff snapshot. Its checker validates listed files and permits new repository files. Intentional changes to listed files will make the old snapshot check fail; use the contribution guidance when recording a new release.

The [Prototype checks workflow](.github/workflows/ci.yml) runs source syntax, world-model tests, and sample-save checks on pushes to `main` and pull requests. It uses Node.js 24 and does not deploy the game. Browser acceptance remains a separate step. The frozen snapshot checksum check is intentionally separate from normal development CI.

## Continue development

Read the [next-agent brief](NEXT_AGENT_PROMPT.md) and [project instructions](AGENTS.md) before editing. Preserve the approved prototype, meter-based world coordinates, deterministic geography, and saved-world compatibility. Establish a reproducible browser baseline before extending rendering or movement.

The first complete gameplay milestone is:

> Paint an island and forested ridge, choose it from orbit, fly down, land and walk, change something, save, restart, and revisit the identical place.

## Third-party material

See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and the [Three.js license](vendor/THREE-LICENSE.txt). These notices describe third-party materials; they do not establish a new license for this project's own code.
