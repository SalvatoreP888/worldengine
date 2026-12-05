# 02 — Setup, launch, packaging, and troubleshooting

## What the project requires

The canonical project uses JavaScript ES modules, one pinned dependency (`three` version `0.160.1`), and a Node HTTP server. There is no compile/transpile stage. `project/package.json` advertises Node.js 18 or newer. See the recorded environment in `verification/` for what was actually used during assembly; compatibility with every advertised Node version has not been tested.

A renderer launch needs a desktop browser that supports the module syntax and WebGL used by this Three.js release, and working graphics support. Tests in `world.test.mjs` do not need Three.js or a GPU. Python is not needed to run the game or the Node handoff utilities.

## Recommended start: offline package installation

The complete official Three.js 0.160.1 npm archive is included in `vendor/`. From the extracted handoff root:

```sh
cd project
npm install --offline --ignore-scripts --no-save --package-lock=false --no-audit --no-fund ../vendor/three-0.160.1.tgz
npm start
```

Open `http://localhost:5173` on that computer. Keep the terminal running while using the game. Stop the server with Ctrl+C.

The install command deliberately uses the supplied archive, suppresses lifecycle scripts and network audit/funding calls, and leaves the preserved `package.json` and lock-file state unchanged. It creates `node_modules/` on the destination computer. The tarball has been checked against the integrity value reported by npm; metadata and license are in `vendor/`.

The server listens on `127.0.0.1`. This is a local development server, not a published website or an Electron executable. It can be opened by the user on the machine running it. A remote agent must use its own environment's supported preview/tunnel mechanism if one is available; do not claim its localhost is accessible on someone else's PC.

## Normal online installation

From `project/`:

```sh
npm install
npm start
```

This resolves the exact dependency version declared in `package.json`. A normal installation may create a new `package-lock.json`. Keep and review a lock file when establishing the next development release. The original archive did not contain a lock file, so none has been fabricated as part of the preserved baseline.

## Windows and macOS/Linux commands

The basic commands above work in a terminal with Node/npm on PATH. For a different port:

**PowerShell:**

```powershell
$env:PORT = '5180'
npm start
```

**macOS/Linux shell:**

```sh
PORT=5180 npm start
```

Changing the browser origin (including the port or using `127.0.0.1` instead of `localhost`) changes which localStorage save is visible. Export a world before changing launch origins and import it afterward.

## Combined HTML options

### Original prototype

`prototype/Living_Planet_v0.1.html` is preserved exactly. It includes world/game logic and styles in one file, but imports Three.js first from jsDelivr and then from unpkg if needed. It is therefore not an offline artifact. A CDN failure, browser policy, or disabled WebGL can block startup.

### Offline repackaging

`prototype/Living_Planet_Offline.html` embeds the exact renderer module as data and imports it through a Blob URL. It contains the same world and game source, with packaging-specific loader/failure text. This avoids a CDN request for the renderer. Browser security policy and WebGL availability can still affect launch. The verification report distinguishes source/build checks from browser execution.

Neither HTML file is a native installer. Direct `file://` launch may have browser-specific storage behavior. For predictable local saves, prefer the HTTP-served canonical project and export backups. The offline HTML is useful as a portable preview and fallback artifact; edit source in `project/`.

## Rebuild standalone HTML after edits

From the handoff root:

```sh
node tools/build-standalone.mjs --mode=cdn
node tools/build-standalone.mjs --mode=offline
```

The offline mode expects the pinned module at `project/node_modules/three/build/three.module.js`, which the offline npm install provides. It also accepts `--three=/absolute/path/to/three.module.js`. The default outputs are `prototype/Living_Planet_Rebuilt.html` and `prototype/Living_Planet_Offline.html`; the original prototype cannot be overwritten by this utility. Use `--out=/absolute/path/to/new-file.html` for another destination.

This utility is intentionally limited to the current world/game module arrangement. It rejects unknown module shapes. If the project gains workers, additional imports, loaders, or assets, adopt a real bundler deliberately rather than extending string concatenation indefinitely. Bundle the required worker and asset URLs correctly and retain reproducible dependency versions.

## Available verification commands

From `project/`:

```sh
npm test
node --check src/world.mjs
node --check src/game.mjs
node --check server.mjs
```

From the handoff root:

```sh
node tools/check-examples.mjs
node tools/verify-handoff.mjs
```

The example checker invokes the actual importer and compares CPU reconstruction after JSON round-trip. It is not a browser or JSON Schema validator. The structural schema is supplemental; direction-vector length requires runtime validation. The integrity checker compares every listed baseline file against `MANIFEST.json`; it intentionally does not fail on new unlisted development files such as `node_modules/`.

## First manual session

Launch at a consistent local origin. If a valid local save exists, it is restored; otherwise the game begins with an ocean canvas. Paint Land or choose Generate. Rotate, zoom, paint a biome, and make a small Raise edit. Use Alt-click or Explore to enter survey mode. Scroll down and use WASD, Q/E, and drag-to-look. Return to God view, undo an edit, save, export, refresh, and import the export into a clean test origin or profile.

Observe actual render behavior and console errors. Do not substitute the CPU tests or HUD FPS number for visual and performance evidence. The controls reference and testing document provide the complete matrix.

## Troubleshooting

| Symptom | Check and next action |
|---|---|
| `node` or `npm` not found | Install a supported Node runtime on the destination machine and reopen its terminal. The dependency archive does not contain Node. |
| Missing `three.module.js` | Run the documented offline install from `project/`. Verify the file exists under `node_modules/three/build/`. |
| Dependency download error | Use the included tarball command rather than a CDN or registry download. |
| Source HTML opened directly fails imports | Start the local server and use HTTP; the canonical source is not a combined single-file build. |
| Port already in use | Stop the previous server or choose another port. Export/import saves when changing origins. |
| No apparent saved world | Confirm browser profile, hostname, protocol, and port. Local storage is origin-scoped and only one slot exists. |
| Browser reports unsupported/damaged save | Check schema version, exact radius, required fields, dab limits, finite numbers, and direction-vector lengths; use the runtime validator. |
| Biome painting does nothing | It applies only to exposed land above the shoreline threshold, and low-strength override thresholds are documented in known issues. |
| Land briefly disappears after an edit | Inspect the documented cache reset/reselection behavior; reproduce before fixing. |
| Survey moves through a tree | Obstacle collision and embodied movement are not implemented yet. |
| FPS number looks stable despite pauses | The current HUD clamps frame delta; record independent frame times. |
| Graphics context lost | Save/export if available, refresh, and capture the failure conditions. Automatic full recovery is not implemented. |

## Operational boundaries

There are no accounts, database, API keys, cloud backend, hosted game endpoint, or paid services required by the current project. Its persistent world is local JSON data. No project Git remote is configured in the supplied source. A future agent can initialize a repository or follow a user-provided repository workflow, but should not invent an existing deployment or release history.

Keep local development files and backups separate from public releases. If desktop packaging is introduced, explicitly define save directories, migration from browser exports, installer/build targets, update behavior, and platform tests. Those are future implementation tasks.
