# Example worlds

These are newly authored, non-personal fixtures. They are not recovered player saves. All use the fixed 100000 m radius. They cover the current v2 format and legacy v1 compatibility.

| File | File version | Validated as | Seed | Dabs | Size | Purpose |
|---|---:|---|---:|---:|---:|---|
| `generated-world.planet.json` | 2 | v2, generator 2, continents, 38% land, grid `n=128 u16q` | 17 | 0 | 532,877 bytes | Current generated-world example with baked elevation and water grid |
| `blank-ocean.planet.json` | 1 | v2, generator 1, legacy recipe, `grid: null`, default settings | 13428 | 0 | 142 bytes | Legacy blank ocean fixture used for v1 migration/compatibility |
| `painted-island.planet.json` | 1 | v2, generator 1, legacy recipe, `grid: null`, default settings | 44 | 5 | 1,012 bytes | Legacy authored island fixture (land, raise, forest, grass clearing) used for v1 fidelity/migration |

Import any fixture with the game's Import button (limit 2,500,000 bytes). Export or otherwise preserve an existing user world first; importing replaces the active in-memory world as one undoable action, and saving afterward uses the single local slot `living-planet-world-v2`. Legacy v1 fixtures load through the preserved generator 1 evaluator (`project/src/v1.mjs`), so they keep the original four-biome appearance, palette, and tree rule (no baked lakes/rivers or gen2 shader). Use **Generate** in the app to create new generator-2 worlds.

The painted fixture is centered near 14.3239° N, 26.9290° E (close to the prototype's default orbital direction). At its main land/raise dab centre, the preserved generator-1 CPU field returns about 1073.385 m terrain elevation and `forest` biome; the v1 golden test verifies its field, colours, and tree cells match the pre-upgrade implementation. These are deterministic data checks, not screenshot or collision claims.

Run `node tools/check-examples.mjs` from the repository root to validate all fixtures through the actual runtime importer, JSON round-trip, and sampled field/tree determinism (it also asserts that the generated example carries a v2 `u16q` grid and that both legacy v1 fixtures and a canonical v2 world are present). `schemas/planet-v2.schema.json` is the structural companion for v2 (and accepted v1 input); runtime `validateWorld` remains authoritative for direction lengths, base64 grid sizes, and normalization.
